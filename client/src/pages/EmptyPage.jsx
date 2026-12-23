export default function EmptyPage({ title, message }) {
  return (
    <section className="m-auto max-w-sm text-center">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-muted">{message}</p>
    </section>
  );
}