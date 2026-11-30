// The toasts of the page: UI SDK's toast region with the classes of the page, and the queue that shows a short polite message.
import type { JSX } from '@solidjs/web';
import { Toast, ToastRegion, ToastTitle, createToaster, type Toaster } from '@ui-sdk/solid/toast';

export type Notes = Toaster<unknown>;

export const createNotes = (): Notes => createToaster();

export const note = (notes: Notes, text: string, ms: number): void => { notes(text, { duration: ms, priority: 'polite' }); };

export interface NoteRegionProps {
  notes: Notes;
  label: string;
}

export function NoteRegion(props: NoteRegionProps): JSX.Element {
  return (
    <ToastRegion class="notes" toaster={props.notes} aria-label={props.label} side="bottom" align="center" maxVisible={1} shortcut={null}>
      {() => (
        <Toast class="note">
          <ToastTitle class="note-text" />
        </Toast>
      )}
    </ToastRegion>
  );
}
