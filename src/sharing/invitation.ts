import { packForLink, unpackFromLink } from '../wishes/share';

// Lot 13: the link the owner sends to the relatives they share a place with. It travels after the « # »,
// never sent to the host, and holds what the guest's device needs to open the place: the Drive file,
// and the Google client of the owner (a relative creates none), which only signs in to this app. Since
// lot 18, the app's own client: its secret stays in the relay, and the link carries none (s: '').
// The same link serves every guest: only the people the owner added in Drive can open the file.

export interface Invitation {
  fileId: string;
  /** Name of the place. */
  place: string;
  /** Name of the owner on Google. */
  owner: string;
  clientId: string;
  clientSecret: string;
}

const VERSION = 1;

type Packed = { v: number; f: string; p: string; o: string; c: string; s: string };

export function encodeInvitation(invitation: Invitation): Promise<string> {
  const packed: Packed = {
    v: VERSION,
    f: invitation.fileId,
    p: invitation.place,
    o: invitation.owner,
    c: invitation.clientId,
    s: invitation.clientSecret,
  };
  return packForLink(packed);
}

const isText = (value: unknown): value is string => typeof value === 'string';

/** Undefined when the link is cut short or altered. */
export async function decodeInvitation(payload: string): Promise<Invitation | undefined> {
  try {
    const packed = (await unpackFromLink(payload)) as Partial<Packed> | null;
    if (packed?.v !== VERSION || ![packed.f, packed.p, packed.o, packed.c, packed.s].every(isText)) return undefined;
    const { f = '', p = '', o = '', c = '', s = '' } = packed;
    if (!f || !c) return undefined;
    return { fileId: f, place: p, owner: o, clientId: c, clientSecret: s };
  } catch {
    return undefined;
  }
}

/**
 * Finds the invitation in what the guest pastes: the link alone, or the whole message it came in.
 * An app installed on the iPhone's home screen never receives a link: iOS always opens it in Safari,
 * whose data are apart from the app's.
 */
export const pastedInvitation = (text: string): string | undefined => /#\/invitation\/([\w-]+)/.exec(text)?.[1];

/**
 * The page is open in a browser of the iPhone or the iPad, not in the app installed on the home screen:
 * `standalone` exists on Apple's devices only, and is true in the installed app.
 */
export const inAppleBrowser = (browser: object = navigator): boolean => 'standalone' in browser && browser.standalone === false;
