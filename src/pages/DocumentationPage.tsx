import { useRef } from 'react';
import { Prose, TableOfContents } from '@capra/core';
import { REPORT_DATASET, REPORT_SEARCH_ID } from '../../backend/lib/notify.ts';
import { describeSchedule } from '../schedule';

export default function DocumentationPage() {
  const contentRef = useRef<HTMLElement>(null);

  return (
    <div className="doc-layout">
      <div className="doc-content">
        <Prose as="article" ref={contentRef}>
          <h1>Pack Minder</h1>
          <p>
            Pack Minder checks every day for newer versions of the packs installed in your Cribl.Cloud
            organization. You can upgrade them from here, and you can get the same report by email.
          </p>

          <h2>How it works</h2>
          <p>
            The app compares each installed pack with the latest version in the{' '}
            <a href="https://marketplace.cribl.io" target="_blank" rel="noopener noreferrer">
              Cribl Marketplace
            </a>
            . The Cribl UI uses the same catalog to decide whether to offer ⋯ &gt; Upgrade.
          </p>
          <ul>
            <li>
              <strong>Packs</strong> are checked in every Stream Worker Group, every Edge Fleet, and Cribl Search.
            </li>
            <li>
              Packs installed from a Git repository, and custom packs that aren't in the Marketplace, are skipped.
            </li>
          </ul>
          <p>Schedule: {describeSchedule()}. Select Check now on any page to run a check right away.</p>

          <h2>Choose a Worker Group</h2>
          <p>
            The Overview always covers every Worker Group and Fleet. Each pack update and suggested pack is labeled
            with where it applies, for example (Worker Group: Production) or (Fleet: Laptops).
          </p>
          <p>
            On the Packs page, use the Worker Group picker at the top to focus on one Stream Worker Group, Edge Fleet,
            or Cribl Search. Your choice is remembered the next time you open the app. Choose All Worker Groups and
            Fleets to see everything.
          </p>

          <h2>Upgrade packs</h2>
          <ol>
            <li>Open Packs in the left navigation.</li>
            <li>
              Select Upgrade on a row. To upgrade several packs at once, select their rows, then select Upgrade
              selected.
            </li>
            <li>Review the packs and versions in the confirmation dialog, then select Upgrade.</li>
            <li>
              For packs in a Stream Worker Group or an Edge Fleet, commit and deploy that group so the new version
              reaches your Workers.
            </li>
          </ol>
          <p>
            An upgrade makes the same API call as ⋯ &gt; Upgrade in the Cribl UI. The new version replaces the pack's
            default content, and local changes are kept. You can't undo an upgrade from this app. To go back,
            reinstall the earlier version.
          </p>

          <h2>Apps</h2>
          <p>
            Cribl doesn't let an app read or upgrade other apps, so this app checks packs only. To upgrade an app, use
            ⋯ &gt; Upgrade on Cribl's Apps page.
          </p>

          <h2>Suggested packs</h2>
          <p>
            The Overview page also suggests Marketplace packs you haven't installed, based on the data you
            already work with:
          </p>
          <ul>
            <li>Sources and Destinations in each Stream Worker Group and Edge Fleet, except disabled and built-in ones.</li>
            <li>Cribl Search datasets and Cribl Lake datasets.</li>
          </ul>
          <p>
            Each configured item's type and name are matched against the technologies that Marketplace packs name in their titles, tags, and descriptions. For example, a Source named pan_firewall suggests the Palo Alto
            Networks pack. A pack built for one product, such as Cribl Search, is suggested only for data in that
            product. Packs named for a Destination you don't use, such as Exabeam, are skipped. Each suggestion says which
            Source, Destination, or dataset it's based on.
          </p>
          <p>Suggestions refresh once a day when you open the app, and whenever you select Check now.</p>

          <h2>Email report</h2>
          <p>
            The app emails the daily report through Cribl.Cloud's built-in email, the system_email Notification Target.
            You choose the recipients in the app. system_email needs a Cribl.Cloud Enterprise plan.
          </p>
          <h3>Set up</h3>
          <ol>
            <li>Go to Settings &gt; Email.</li>
            <li>Turn on Send the daily report by email, then enter the recipients.</li>
            <li>
              Confirm the App URL. The email links to its Packs page. To find the URL, open this app in Cribl and copy
              the address from your browser.
            </li>
            <li>Select Send test email to have Cribl send its standard test message to the recipients.</li>
            <li>Select Save. Review the changes the app will make in Cribl, then select Save and apply.</li>
          </ol>
          <h3>How email delivery works</h3>
          <p>
            Saving creates a small Cribl Lake dataset, {REPORT_DATASET}, and one saved search in Cribl Search,{' '}
            {REPORT_SEARCH_ID}, with an email notification through system_email. The daily check runs every morning
            shortly before 8:00 AM Eastern Time and writes its report to the dataset. At 8:00 AM Eastern, on the days
            your frequency picks, the saved search reads that morning's report and Cribl emails it: the number of packs
            with a newer version, and each pack with its Worker Group or Fleet.
          </p>
          <p>
            The app changes the saved search and its notification only when you save Settings and confirm. Nothing is
            changed or deleted automatically.
          </p>
          <h3>When the email is sent</h3>
          <ul>
            <li>Daily: every day at 8:00 AM Eastern Time.</li>
            <li>Weekly: every Monday at 8:00 AM Eastern Time.</li>
            <li>Monthly: on the 1st of every month at 8:00 AM Eastern Time.</li>
          </ul>
          <p>
            The email is sent only when at least one pack has an update. To get it even when nothing has changed, turn
            on Also send when everything is up to date. Eastern Time follows daylight saving time. Check now updates
            the app right away but doesn&apos;t send an email; the next email always reflects that morning&apos;s
            check.
          </p>

          <h2>Permissions</h2>
          <p>The app reads and upgrades only what an admin approves when installing it:</p>
          <ul>
            <li>Read Worker Groups and Fleets, and read and upgrade the packs in them.</li>
            <li>Read Sources, Destinations, Search datasets, and Lake datasets, to suggest packs.</li>
            <li>Read the public Cribl Marketplace catalog.</li>
            <li>
              Check that the system_email Notification Target exists, and send its test message. Create and change the
              app's own saved search and its email notification in Cribl Search, and its Lake dataset for daily reports.
              Write one report event a day.
            </li>
          </ul>

          <h2>Troubleshooting</h2>
          <ul>
            <li>
              <strong>The Worker Group picker is missing groups or Fleets.</strong> The app couldn't read the group list
              and is showing only the groups found by the last check. The warning on the Packs page gives the reason.
              Check that an admin hasn't removed the app's permission to read Worker Groups and Fleets.
            </li>
            <li>
              <strong>A group shows an error on the Overview page.</strong> Some groups, such as Outposts, don't host
              packs. Other groups are still checked.
            </li>
            <li>
              <strong>The email doesn't arrive.</strong> Check your Spam or Junk folder first: mail from system_email
              comes from a criblcloud.email address, which spam filters often catch. Then select Send test email: if
              Cribl can't send, its error shows there. Settings &gt; Email also shows whether the last daily report was
              handed to Cribl.
            </li>
            <li>
              <strong>Settings says Cribl.Cloud email isn't available.</strong> system_email needs a Cribl.Cloud
              Enterprise plan, and Cribl can turn it off for an organization. Ask Cribl Support.
            </li>
            <li>
              <strong>An item is up to date here but Cribl offers an upgrade.</strong> The item was probably installed
              under a different id or from a different source. Upgrade it from the Cribl UI.
            </li>
          </ul>
        </Prose>
      </div>
      <aside className="doc-rail">
        <TableOfContents contentRef={contentRef} />
      </aside>
    </div>
  );
}
