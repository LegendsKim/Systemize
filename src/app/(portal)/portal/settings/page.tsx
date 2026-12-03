import Link from "next/link";
import { requirePortalIdentity } from "@/features/portal/auth/session";
import { describePushDevice } from "@/features/portal/pwa/device-label";
import { PushSettingsPanel } from "@/features/portal/pwa/PushSettingsPanel";
import { PwaSignOutForm } from "@/features/portal/pwa/PwaSignOutForm";
import { formatPortalDateTime } from "@/features/portal/workflow/format";
import { getPublicEnv } from "@/lib/env/client";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPushSettingsSnapshot } from "@/server/repositories/push.repository";

/*
 * The "עוד" destination. On a phone this is the only place the account itself lives: the
 * top bar carries the brand and nothing else, so identity, the notification log and
 * sign-out all have to be reachable from here. Sign-out in particular had no route at all
 * on mobile — the only one lived in a desktop-only block in the layout.
 */
export default async function PortalSettingsPage() {
  const identity = await requirePortalIdentity();
  const supabase = await createServerSupabaseClient();
  const snapshot = await getPushSettingsSnapshot(supabase, identity.userId);
  const publicKey = getPublicEnv().NEXT_PUBLIC_VAPID_PUBLIC_KEY;

  return (
    <main id="main-content" className="portal-main portal-more-page">
      <div className="portal-page-heading">
        <p className="portal-eyebrow">עוד</p>
        <h1>החשבון שלך</h1>
      </div>

      <section className="portal-account-card" aria-label="פרטי החשבון">
        <span className="portal-account-avatar" aria-hidden="true">
          {identity.fullName.trim().charAt(0)}
        </span>
        <div>
          <strong>{identity.fullName}</strong>
          <p>{identity.email}</p>
        </div>
      </section>

      <nav className="portal-more-links" aria-label="קישורים נוספים">
        <Link href="/portal/notifications">
          <span>יומן ההתראות</span>
          <small>כל מה שנשלח אליך, שמור במקום אחד</small>
        </Link>
        <Link href="/portal/documents">
          <span>המסמכים שלך</span>
          <small>גרסאות מחייבות והורדות PDF</small>
        </Link>
      </nav>

      <PushSettingsPanel
        publicKey={publicKey}
        mutedCategories={snapshot.mutedCategories}
        devices={snapshot.devices.map((device) => ({
          id: device.id,
          label: describePushDevice(device.userAgent),
          lastSeenLabel: formatPortalDateTime(device.lastSeenAt),
        }))}
      />

      <section className="portal-sign-out" aria-label="יציאה מהחשבון">
        <p>
          היציאה מנקה את המידע השמור במכשיר הזה. הכניסה הבאה היא לחיצה אחת עם
          אותו חשבון Google.
        </p>
        <PwaSignOutForm
          buttonClassName="portal-secondary-action"
          buttonVariant="danger"
        />
      </section>
    </main>
  );
}
