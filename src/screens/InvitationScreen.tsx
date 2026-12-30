import { useEffect, useState } from 'preact/hooks';
import { LinkIcon } from '../components/icons';
import { Screen } from '../components/Screen';
import { db } from '../db/db';
import { useLiveQuery } from '../db/useLiveQuery';
import { routeHref } from '../router';
import { openInvitation } from '../sharing/guest';
import { decodeInvitation, inAppleBrowser, type Invitation } from '../sharing/invitation';
import { fr } from '../textes/fr';

interface InvitationData {
  /** The place is one of this device's own, shared by its owner. */
  own: boolean;
  /** The place is already copied on this device. */
  opened: boolean;
}

/**
 * On the iPhone, the link of the message opens Safari, whose data are apart from those of the app installed
 * on the home screen: the invitation is copied here, then pasted in the app (« Partage en famille »).
 */
function CopyForApp() {
  const [message, setMessage] = useState('');
  const copy = () => {
    navigator.clipboard.writeText(window.location.href).then(
      () => {
        setMessage(fr.sharing.copiedForApp);
      },
      () => {
        setMessage(fr.sharing.linkFailed);
      },
    );
  };
  return (
    <section class="card book-card" aria-labelledby="copy-for-app-title">
      <h2 class="setting__label" id="copy-for-app-title">
        {fr.sharing.copyForAppTitle}
      </h2>
      <p class="screen__intro">{fr.sharing.copyForAppText}</p>
      <button type="button" class="button button--secondary button--large" onClick={copy}>
        <LinkIcon size={20} />
        {fr.sharing.copyForApp}
      </button>
      <p class="status-line" role="status">
        {message}
      </p>
    </section>
  );
}

/** The link sent by the owner of a place (lot 13): the place is opened once with Google's file picker. */
export function InvitationScreen({ payload }: { payload: string }) {
  const [invitation, setInvitation] = useState<Invitation | null>();
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void decodeInvitation(payload).then((value) => {
      if (active) setInvitation(value ?? null);
    });
    const update = () => {
      setOnline(navigator.onLine);
    };
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      active = false;
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [payload]);

  const fileId = invitation?.fileId;
  const data = useLiveQuery<InvitationData | undefined>(
    async () => {
      if (!fileId) return undefined;
      const [sites, place] = await Promise.all([db.sites.toArray(), db.sharedPlaces.get(fileId)]);
      return {
        own: sites.some((site) => site.share?.fileId === fileId),
        opened: Boolean(place?.contents && place.endedAt === undefined),
      };
    },
    [fileId],
    undefined,
  );

  if (invitation === undefined) return <main class="screen" />;
  if (invitation === null) {
    return (
      <Screen title={fr.sharing.invitationTitle}>
        <p class="screen__intro">{fr.sharing.invalid}</p>
      </Screen>
    );
  }

  const owner = invitation.owner || fr.sharing.someone;
  return (
    <Screen title={fr.sharing.invitationTitle}>
      <p class="screen__intro">{fr.sharing.invitationText(owner, invitation.place)}</p>
      {data && !data.own && inAppleBrowser() && <CopyForApp />}
      {data?.own ? (
        <p class="screen__intro">{fr.sharing.ownPlace}</p>
      ) : data?.opened ? (
        <a class="button button--primary button--large" href={routeHref('sharedPlace', invitation.fileId)}>
          {fr.sharing.consult(invitation.place)}
        </a>
      ) : (
        <>
          <p class="screen__intro">{fr.sharing.invitationSteps(fr.sharing.fileName(invitation.place))}</p>
          {!online && <p class="field__hint">{fr.sharing.openOffline}</p>}
          <button
            type="button"
            class="button button--primary button--large"
            disabled={!online || busy || !data}
            onClick={() => {
              setBusy(true);
              void openInvitation(invitation).finally(() => {
                setBusy(false);
              });
            }}
          >
            {fr.sharing.open}
          </button>
        </>
      )}
    </Screen>
  );
}
