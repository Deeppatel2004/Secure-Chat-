export default function Field({ label, name, type = 'text', ...rest }) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      <input
        name={name}
        type={type}
        required
        className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2"
        {...rest}
      />
    </label>
  );
}