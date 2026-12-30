// The MGIQ block. Keep this file and its .mgiq styles the same on metrixiq.co.uk and switchhubiq.co.uk.
const products = [
  {
    name: "MetrixIQ",
    url: "https://www.metrixiq.co.uk",
    text: "Scorecard software for delivery companies: driver scores, coaching and weekly reports in one place.",
    mark: (
      <svg width="40" height="40" viewBox="0 0 38 38" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="36" height="36" rx="10" fill="#0b1f33" stroke="#3a4f68" />
        <path d="M9 11.5 14.8 27l4.2-8.6L23.2 27 29 11.5" stroke="#66e3ce" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11.5 11.5h15" stroke="#9b90ff" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "SwitchHubIQ",
    url: "https://switchhubiq.co.uk",
    text: "An AI receptionist for small businesses. It answers MetrixIQ’s own phone line.",
    mark: (
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect width="40" height="40" rx="11" fill="#6240ed" />
        <path d="M8 19v3m6-9v14m6-19v24m6-19v14m6-8v3" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="32" cy="10" r="3.2" fill="#67ffd2" />
      </svg>
    ),
  },
];

export default function Mgiq({ here }) {
  return (
    <section className="mgiq" aria-labelledby="mgiq-title">
      <div className="mgiq-in">
        <h2 id="mgiq-title">Two products, one name: MGIQ</h2>
        <p>Both are made in Leeds for UK businesses.</p>
        <div className="mgiq-cards">
          {products.map((p) => (
            <div className="mgiq-card" key={p.name}>
              <div className="mgiq-name">{p.mark}<h3>{p.name}</h3></div>
              <p>{p.text}</p>
              {p.name === here ? <span className="mgiq-here">You’re on this site</span> : <a href={p.url}>Visit {p.name} →</a>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
