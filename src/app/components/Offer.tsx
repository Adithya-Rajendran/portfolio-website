// The offer to read an article in its room: the button #stepin with the words of the reader and the place of the room.
import type { JSX } from '@solidjs/web';
import type { RoomId } from '../../engine/types.ts';
import { useContent } from '../state/content.ts';
import { useStation } from '../state/station.ts';
import { Button } from '../ui/Button.tsx';
import '../../styles/offer.css';

export interface OfferAsk {
  room: RoomId;
  accept(): void;
}

export interface OfferProps {
  ask: OfferAsk;
}

export function Offer(props: OfferProps): JSX.Element {
  const { state } = useStation();
  const content = useContent();
  const say = (text: string) => text.replace('{place}', content.rooms[props.ask.room]?.place ?? '');
  return (
    <Button id="stepin" onClick={() => props.ask.accept()}>
      <small>{say(state.room().status === 'ready' ? content.reader.ready : content.reader.offer)}</small>{say(content.reader.enter)}
    </Button>
  );
}
