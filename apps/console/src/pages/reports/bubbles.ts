// A captured message as a chat bubble (design 06 §9.3): the reported member's on the start side in grey, the
// reporter's on the end side in the tint, so the side and the sender's name say who wrote it, not colour alone.
export function bubbleSide(sender: string): string {
  return sender === 'reporter'
    ? 'justify-self-end justify-items-end'
    : 'justify-self-start justify-items-start';
}

export function bubble(sender: string): string {
  const fill = sender === 'reporter' ? 'bg-secondary text-secondary-foreground' : 'bg-muted';
  return `w-fit rounded-lg px-3 py-2 whitespace-pre-wrap ${fill}`;
}
