import { useEffect, useRef, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

/**
 * A search box for a search kept in the URL. The box shows each keystroke;
 * `write` gets the trimmed text once typing pauses. A search set from outside
 * the box, such as Back or a link, shows in it.
 */
export function useSearchText(search: string, write: (next: string) => void) {
  const [text, setText] = useState(search);
  const written = useRef(search);
  const debouncedWrite = useDebouncedCallback((next: string) => {
    written.current = next;
    write(next);
  }, 300);
  useEffect(() => {
    if (search !== written.current) {
      written.current = search;
      debouncedWrite.cancel();
      setText(search);
    }
  }, [search, debouncedWrite]);

  function onTextChange(next: string) {
    setText(next);
    debouncedWrite(next.trim());
  }
  return [text, onTextChange] as const;
}
