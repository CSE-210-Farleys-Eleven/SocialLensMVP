import type { ReactNode } from 'react';
import type { SectionHelp } from '../../src/ui';

export function Status({ text }: { text?: string }) {
  return text ? <span className="status">{text}</span> : null;
}

export function Result({ value, status, compact, secondary }: {
  value: string;
  status?: string;
  compact?: boolean;
  secondary?: boolean;
}) {
  const size = compact ? 'key-result' : secondary ? 'secondary-number' : 'big-number';
  return <><div className={size}>{value}</div><Status text={status} /></>;
}

export function Section({ title, help, featured, children }: { title?: string; help?: SectionHelp; featured?: boolean; children: ReactNode }) {
  return <section className={featured ? "section featured" : "section"}>
    {title && <h3>{title}</h3>}
    {help && <details><summary>{help.whatThisShows}</summary><p>{help.info}</p></details>}
    {children}
  </section>;
}

export function Table({ headers, rows, scrollLabel }: { headers: string[]; rows: { id: string; cells: ReactNode[] }[]; scrollLabel?: string }) {
  return <div className={scrollLabel ? "table-scroll table-scroll-labelled" : "table-scroll"}
    role={scrollLabel ? "region" : undefined} aria-label={scrollLabel} tabIndex={scrollLabel ? 0 : undefined}><table><thead><tr>{headers.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{rows.map(r => <tr key={r.id}>{r.cells.map((value, i) => i === 0
      ? <th key={i} scope="row">{value}</th>
      : <td key={i}>{value}</td>)}</tr>)}</tbody></table></div>;
}
