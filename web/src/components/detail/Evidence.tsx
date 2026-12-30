/** The quoted source wording behind a fact, entity or relationship. */
export function Evidence({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <blockquote className="evidence untrusted">
      <span className="visually-hidden">Evidence: </span>
      {text}
    </blockquote>
  );
}
