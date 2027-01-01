import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { NewShowForm } from "@/components/NewShowForm";
import { DEMO_SLUG } from "@/lib/demo";
import { formatShowDate, statusLabel } from "@/lib/format";
import { requestOrigin } from "@/lib/origin";
import { DEMO_PROMPT } from "@/lib/prompt";
import { StoreError, getShow } from "@/lib/store";
import type { Show } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const origin = await requestOrigin();
  const mcpUrl = `${origin}/mcp`;
  const demoHref = `/s/${DEMO_SLUG}`;
  let demo: Show | null = null;
  try {
    demo = getShow(DEMO_SLUG);
  } catch (error) {
    if (!(error instanceof StoreError && error.status === 404)) throw error;
  }

  return (
    <main className="wrap">
      <header className="topbar">
        <Link href="/" className="mark">
          Stagehand
        </Link>
        <p className="eyebrow">Live call sheets</p>
      </header>

      <section className="hero">
        <div>
          <p className="eyebrow">For planners, not for chat</p>
          <h1>
            The crew still has the day <em>after the chat ends.</em>
          </h1>
          <p className="lede">
            A planner tells Claude the run of show. Claude sends the cues here. Caterers, DJs and
            families open one link, and a person can change the time when dinner slips. Stagehand
            never calls an AI. The customer’s own Claude plan does the writing.
          </p>
          <div className="actions">
            <Link className="solid-button" href={demoHref}>
              Open the demo show
            </Link>
            <a className="ghost-button" href="#connect">
              Connect Claude
            </a>
          </div>
        </div>
        <aside className="mini-sheet">
          <p className="eyebrow">Sample demo sheet</p>
          {demo ? (
            <>
              <h2 style={{ marginTop: 6 }}>{demo.title}</h2>
              <div className="meta-line">
                <span>{demo.venue}</span>
              </div>
              <div className="meta-line">
                <span>{formatShowDate(demo.eventDate)}</span>
              </div>
              {demo.cues.map((cue) => (
                <div className="cue-line" key={cue.id}>
                  <span>
                    {cue.time} {cue.title}
                  </span>
                  <span>{statusLabel(cue.status)}</span>
                </div>
              ))}
              <p>
                <Link href={demoHref}>Open this sheet</Link>
              </p>
              <p className="fine">Sample data for the review. Not a real booking.</p>
            </>
          ) : (
            <>
              <h2 style={{ marginTop: 6 }}>Demo show not set up yet</h2>
              <p className="fine">
                Open a show below, then add cues with Claude. The demo show is at <code>{demoHref}</code> once it is
                created.
              </p>
            </>
          )}
        </aside>
      </section>

      <section className="section">
        <dl className="beats">
          <div>
            <dt>01 Claude writes</dt>
            <dd>The planner types the day in Claude. Claude calls Stagehand. The cues land on the sheet.</dd>
          </div>
          <div>
            <dt>02 A person edits</dt>
            <dd>The producer changes a time, an owner, or a note. The crew sees the correction.</dd>
          </div>
          <div>
            <dt>03 The link stays up</dt>
            <dd>Twelve vendors are not in that Claude chat. They keep the same link until the night ends.</dd>
          </div>
        </dl>
      </section>

      <section className="section" id="connect">
        <h2>Connect it to Claude</h2>
        <div className="connect-grid">
          <div>
            <ol className="steps">
              <li>Open Claude and go to Customize, then Connectors.</li>
              <li>Choose Add, then Add custom connector.</li>
              <li>Paste the MCP address below. Name it Stagehand.</li>
              <li>Choose No sign-in. Leave transport on Streamable HTTP.</li>
              <li>In a new chat, open the plus menu, then Connectors, and turn Stagehand on.</li>
              <li>
                Paste the prompt. Then open the demo show and edit a time yourself. If earlier visitors left
                extra cues, press Reset demo on the sheet first.
              </li>
            </ol>
            <p className="fine">
              Claude Desktop uses the same connectors. Claude Code, from this machine, can add it with{" "}
              <code>claude mcp add --transport http stagehand {mcpUrl}</code>
            </p>
          </div>
          <div>
            <p className="eyebrow">MCP address</p>
            <div className="url-row">
              <pre>{mcpUrl}</pre>
              <CopyButton value={mcpUrl} label="Copy" />
            </div>
            <p className="eyebrow">Prompt for the demo</p>
            <div className="url-row">
              <pre>{DEMO_PROMPT}</pre>
              <CopyButton value={DEMO_PROMPT} label="Copy" />
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="money">
        <h2>What it costs, and what it charges</h2>
        <table className="money-table">
          <tbody>
            <tr>
              <th>Cost to run</th>
              <td>
                One small Node server, about $7 a month, holds hundreds of shows. There is no OpenAI
                or Anthropic bill. Each customer pays their own Claude plan.
              </td>
            </tr>
            <tr>
              <th>Price</th>
              <td>₹499 for one event, or ₹1,499 a month for a planner who runs several.</td>
            </tr>
            <tr>
              <th>First 100 customers</th>
              <td>
                College festivals through union contacts in Kerala, then wedding planners in
                Thiruvananthapuram and Kochi. First event free, the second is paid. One WhatsApp demo
                each.
              </td>
            </tr>
            <tr>
              <th>Goal: year 1</th>
              <td>About 200 paid events from part-time selling. The same server still covers it.</td>
            </tr>
            <tr>
              <th>Goal: year 3</th>
              <td>
                Planner subscriptions across Kerala and Tamil Nadu, plus a vendor view where the
                caterer marks their own cue done. Target: 80 planners on the monthly plan.
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="section">
        <h2>Open a show without Claude</h2>
        <p className="fine">A person can start the sheet here. Claude can add to it afterwards.</p>
        <NewShowForm />
      </section>

      <footer className="site-footer">
        <span>Stagehand. No model is called from this server.</span>
        <span>Midhun Narayan · Thiruvananthapuram</span>
      </footer>
    </main>
  );
}
