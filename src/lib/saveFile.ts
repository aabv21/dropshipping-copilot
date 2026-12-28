/** Leaves a file in the person's downloads. */
export function saveFile(name: string, content: Blob): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(content);
  link.download = name;
  link.click();
  // Not at once: some browsers read the file after the click is over.
  setTimeout(() => { URL.revokeObjectURL(link.href); }, 60_000);
}
