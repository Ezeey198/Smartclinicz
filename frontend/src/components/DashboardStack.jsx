import { LinkMap } from "./LinkMap";

// The dashboards of every role a person holds, one under the other, each headed by its role and each with its own role's page addresses.
export default function DashboardStack({ parts }) {
  return (
    <div className="dash-stack">
      {parts.map((p) => (
        <section key={p.sig}>
          {parts.length > 1 && <h2 className="dash-role">{p.label}</h2>}
          <LinkMap.Provider value={p.links}>{p.element}</LinkMap.Provider>
        </section>))}
    </div>
  );
}
