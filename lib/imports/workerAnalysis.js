import { analyseFiles as analyseOnMain } from "../analyzer";

const WORKER_EXTENSIONS = new Set(["xlsx","xls","xlsm","xlsb","ods","fods","csv","tsv","txt","json"]);
export function canAnalyseInWorker(files) {
  return files.length > 0 && files.every(file => WORKER_EXTENSIONS.has(file.name.split(".").pop()?.toLowerCase()));
}

function runWorker(files) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./analysis.worker.js", import.meta.url), { type: "module" });
    let timer;
    const finish = (error, result) => {
      clearTimeout(timer);
      worker.terminate();
      if (error) reject(error); else resolve(result);
    };
    worker.onmessage = ({ data }) => {
      if (data?.ok) finish(null, data.result);
      else finish(new Error(data?.message || "Worker analysis failed."));
    };
    worker.onerror = () => finish(new Error("Report worker unavailable."));
    worker.onmessageerror = () => finish(new Error("Report worker response could not be read."));
    timer = setTimeout(() => finish(new Error("Report worker timed out.")), 120000);
    try { worker.postMessage({ files }); } catch (error) { finish(error); }
  });
}

// All files in one batch share the same identity and metric merge algorithm.
// Keep mixed PDF/HTML/XML batches on the original path, including DOM-based parsers.
export async function analyseFiles(files) {
  if (typeof Worker === "undefined" || !canAnalyseInWorker(files)) return analyseOnMain(files);
  try { return await runWorker(files); }
  catch { return analyseOnMain(files); }
}
