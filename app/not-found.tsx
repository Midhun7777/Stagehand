import Link from "next/link";

export default function NotFound() {
  return (
    <main className="wrap" style={{ padding: "48px 0" }}>
      <p className="mark">Stagehand</p>
      <h1>That show is not on the board.</h1>
      <p>Open the demo, or start a new show from the front page.</p>
      <p>
        <Link href="/" className="solid-button">
          Back to Stagehand
        </Link>
      </p>
    </main>
  );
}
