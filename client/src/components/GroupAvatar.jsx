// The group picture, or its first letter if it has none.
export default function GroupAvatar({ chat }) {
  const shape = 'h-10 w-10 shrink-0 rounded-full border border-line';
  // Only show pictures of the kind this app makes, never a web address.
  if (chat.picture?.startsWith('data:image/jpeg;base64,')) {
    return <img src={chat.picture} alt="" className={`${shape} object-cover`} />;
  }
  return (
    <span aria-hidden="true" className={`${shape} flex items-center justify-center bg-bg font-bold text-accent`}>
      {[...chat.username][0]?.toUpperCase()}
    </span>
  );
}