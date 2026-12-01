// Browser worker: only spreadsheet, text and JSON batches are routed here.
import { analyseFiles } from "../analyzer";
self.onmessage = async ({ data }) => {
  try {
    const result = await analyseFiles(data.files);
    self.postMessage({ ok: true, result });
  } catch (error) {
    self.postMessage({ ok: false, message: error?.message || "Report analysis failed." });
  }
};
