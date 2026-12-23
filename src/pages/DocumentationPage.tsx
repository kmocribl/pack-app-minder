import { useRef } from 'react';
import { Prose, TableOfContents } from '@capra/core';
import logoUrl from '/welcome-logo.png?url';
import { describeSchedule } from '../schedule';

export default function DocumentationPage() {
  const contentRef = useRef<HTMLElement>(null);

  return (
    <div className="doc-layout">
      <div className="doc-content">
        <Prose as="article" ref={contentRef}>
          <div className="doc-logo-wrapper">
            <img src={logoUrl} alt="Pack Minder" className="doc-logo" />
          </div>

          <p>
            Pack Minder helps you keep your Cribl packs up to date. It checks daily for newer
            versions of every installed pack across all your Stream Worker Groups, Edge Fleets,
            and Cribl Search. You can upgrade packs in place, track where each pack is deployed,
            analyze what a pack does, and receive email reports when updates are available.
          </p>

          <h2>Overview</h2>
          <p>
            The Overview page is your dashboard. It shows the current state of your packs at a
            glance and surfaces recommendations.
          </p>
          <h3>Metric cards</h3>
          <p>
            Three cards appear at the top: the number of pack updates available, the total installed
            packs checked, and the next scheduled check time. Below them, per-group metric boxes
            show how many updates are available in each Worker Group, Fleet, or Search instance,
            sorted by product type.
          </p>
          <h3>Suggested packs</h3>
          <p>
            Pack Minder suggests Marketplace packs you haven't installed based on the Sources,
            Destinations, and datasets you have configured. Each suggestion shows keyword tags,
            a description, which Source or Destination triggered it, and product icons indicating
            whether it is a Stream, Edge, or Search pack.
          </p>
          <p>
            Select <strong>Install</strong> on a suggestion to install it. If the pack applies to
            multiple groups, a confirmation dialog lets you choose which group to install it in.
            After installing, remember to commit and deploy the group.
          </p>
          <p>
            Suggestions refresh once a day when you open the app, and whenever you select
            <strong> Check now</strong>.
          </p>
          <h3>Email alert</h3>
          <p>
            If email notifications are not configured, a banner links to Settings so you can
            set them up.
          </p>

          <h2>Packs</h2>
          <p>
            The Packs page is a table-based inventory of every installed pack. Use the Worker
            Group picker at the top to focus on a single group, or select <strong>All Worker
            Groups and Fleets</strong> to see everything.
          </p>
          <h3>Table columns</h3>
          <ul>
            <li><strong>Pack</strong> &mdash; the pack name and its pack id.</li>
            <li><strong>Group</strong> &mdash; the Worker Group, Fleet, or Search instance the pack belongs to.</li>
            <li><strong>Current / Latest</strong> &mdash; the installed version and the newest version available in the Marketplace.</li>
            <li><strong>Status</strong> &mdash; <em>In Use</em> if the pack is referenced in a route, or <em>Inactive</em> if installed but not routed.</li>
            <li><strong>Source</strong> &mdash; how the pack was installed: Marketplace, Git, or Local.</li>
            <li><strong>Actions</strong> &mdash; contextual buttons described below.</li>
          </ul>
          <h3>Actions</h3>
          <ul>
            <li><strong>Upgrade</strong> &mdash; appears when a newer Marketplace version is available. Upgrades the pack in place, keeping your local customizations.</li>
            <li><strong>Switch to Marketplace</strong> &mdash; appears for packs installed from Git or locally that also exist in the Marketplace. Switches the install source so future upgrades come from the Marketplace.</li>
            <li><strong>Analyze</strong> &mdash; opens the Pack Analyzer pre-filled with the pack and its group.</li>
          </ul>
          <h3>Bulk upgrade</h3>
          <p>
            Select the checkbox on multiple rows, then select <strong>Upgrade all selected</strong>
            to upgrade several packs at once. A confirmation dialog lists the packs and versions
            and reminds you to commit and deploy afterward.
          </p>
          <h3>Grouped view</h3>
          <p>
            When viewing all groups, packs are organized in collapsible sections by Worker Group
            or Fleet, each with a product icon (Stream, Edge, or Search).
          </p>

          <h2>Pack Locator</h2>
          <p>
            The Pack Locator is a pack-centric view. Instead of browsing by group, you select a
            pack and see every group it is deployed to.
          </p>
          <h3>Locating a pack</h3>
          <ol>
            <li>Select a pack from the searchable dropdown at the top.</li>
            <li>
              A card appears for each group that has the pack installed, showing the product icon,
              pack id, installed version, latest version, and install source.
            </li>
            <li>
              Use the <strong>Upgrade</strong> or <strong>Switch to Marketplace</strong> button on
              each card, or select multiple cards and use <strong>Upgrade all selected</strong>.
            </li>
          </ol>
          <p>
            If the same pack is installed from different sources in different groups (for example
            Marketplace in one and Git in another), an alert highlights the inconsistency.
          </p>

          <h2>Pack Analyzer</h2>
          <p>
            The Pack Analyzer inspects a pack's pipelines to help you understand what it does
            without leaving the app.
          </p>
          <h3>Analyzing a pack</h3>
          <ol>
            <li>Select a Worker Group or Fleet, then select a pack.</li>
            <li>
              A summary card shows the total pipeline count, active function count, and category
              pills (for example Parsing, Masking, Aggregation).
            </li>
            <li>Use the filter dropdown to narrow the list to specific pipelines.</li>
          </ol>
          <h3>Flow diagram</h3>
          <p>
            Each pipeline is displayed in a collapsible section. Inside, a horizontal flow diagram
            shows each function as a node connected by arrows in processing order. Nodes display
            the function name and category, and are visually dimmed if the function is disabled.
            Hover over a node for a tooltip with the function's description.
          </p>
          <h3>Detail drawer</h3>
          <p>
            Select a pipeline's detail icon to open a drawer with the complete function list,
            including each function's category and description.
          </p>

          <h2>Settings</h2>
          <p>
            Settings has two tabs: <strong>Email</strong> and <strong>Schedule</strong>.
          </p>
          <h3>Email tab</h3>
          <p>
            Configure the daily email report that notifies you when packs have available updates.
          </p>
          <ol>
            <li>Turn on <strong>Send the report by email</strong>.</li>
            <li>Choose a frequency: Daily, Weekly, or Monthly.</li>
            <li>Set the send time and timezone using the dropdowns.</li>
            <li>Enter one or more recipient email addresses, separated by commas.</li>
            <li>
              Confirm the App URL. The email includes a link to your Packs page. To find the URL,
              open this app in Cribl and copy the address from your browser.
            </li>
            <li>
              Optionally turn on <strong>Also send when everything is up to date</strong> to
              receive the report even when no packs need an update.
            </li>
            <li>
              Select <strong>Send test email</strong> to verify delivery, then select
              <strong> Save</strong>. Review the changes the app will make in Cribl and confirm.
            </li>
          </ol>
          <p>
            The email is delivered through Cribl.Cloud's built-in <em>system_email</em> Notification
            Target, which requires a Cribl.Cloud Enterprise plan.
          </p>
          <h3>Schedule tab</h3>
          <p>
            A read-only view of the current schedule: the email frequency, the next scheduled
            check, and when the last check ran. The daily check schedule
            is {describeSchedule()}.
          </p>

          <h2>Permissions</h2>
          <p>The app reads and upgrades only what an admin approves when installing it:</p>
          <ul>
            <li>Read Worker Groups and Fleets, and read and upgrade the packs in them.</li>
            <li>Read Sources, Destinations, Search datasets, and Lake datasets to suggest packs.</li>
            <li>Read the public Cribl Marketplace catalog.</li>
            <li>Read routes to determine pack usage status.</li>
            <li>
              Check that the system_email Notification Target exists, send its test message, and
              create the app's own saved search and email notification in Cribl Search.
            </li>
          </ul>

          <h2>Troubleshooting</h2>
          <ul>
            <li>
              <strong>A group shows an error on the Overview page.</strong> Some groups, such as
              Outposts, don't host packs. Other groups are still checked.
            </li>
            <li>
              <strong>The email doesn't arrive.</strong> Check your Spam or Junk folder: mail from
              system_email comes from a criblcloud.email address. Then select Send test email in
              Settings. If Cribl can't send, the error shows there. Settings also shows whether
              the last daily report was handed to Cribl.
            </li>
            <li>
              <strong>Settings says Cribl.Cloud email isn't available.</strong> system_email
              needs a Cribl.Cloud Enterprise plan. Contact Cribl Support.
            </li>
            <li>
              <strong>A pack shows as up to date here but Cribl offers an upgrade.</strong> The
              pack may have been installed under a different id or from a different source. Upgrade
              it from the Cribl UI.
            </li>
            <li>
              <strong>A pack shows as Inactive.</strong> The pack is installed but not referenced
              in any route. It may still be in use through other mechanisms not tracked by the app.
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
