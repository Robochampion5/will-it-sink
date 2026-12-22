import { useLang } from './LangContext'
import './panels.css'

type Props = { text: { title: string; lines: string[] } | null; reached: string | null }

// Public flood reports near the pin, and the way to add one. Without reports to show, the link stands alone.
export function PlaceReports({ text, reached }: Props) {
  const { t } = useLang()
  const link = (
    <a className="report" href="https://tourist.traffy.in.th/report" target="_blank" rel="noopener noreferrer">
      {t.reports.send}
    </a>
  )
  if (!text) return <p>{link}</p>
  return (
    <section className="panel place" aria-labelledby="place-title">
      <h2 id="place-title">{text.title}</h2>
      {[...text.lines, ...(reached ? [reached] : [])].map((line) => (
        <p key={line}>{line}</p>
      ))}
      {link}
    </section>
  )
}
