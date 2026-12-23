import { Prose, Text } from '@capra/core';
import logoUrl from '/welcome-logo.png?url';
import { version } from '../../package.json';

const FEATURES = [
  { title: 'Overview Dashboard', description: 'See pack health across all Worker Groups, Fleets, and Search at a glance, with suggestions for new packs.' },
  { title: 'Packs Inventory', description: 'View every installed pack, its version, install source, and whether it is actively used in routes.' },
  { title: 'Pack Locator', description: 'Find which groups a specific pack is deployed to and upgrade or switch install sources.' },
  { title: 'Pack Analyzer', description: 'Inspect a pack\'s pipelines, functions, and data flow to understand what it does.' },
  { title: 'Email Reports', description: 'Receive scheduled email summaries when packs have available updates.' },
];

export default function WelcomePage() {
  return (
    <div className="welcome-page">
      <div className="welcome-hero">
        <img src={logoUrl} alt="Pack Minder" className="welcome-logo" />
        <Text variant="body-sm-normal">Version {version}</Text>
      </div>

      <Prose>
        <p>
          Pack Minder helps you keep your Cribl packs up to date. It checks daily for newer versions
          across all your Worker Groups, Fleets, and Search, lets you upgrade in place, and emails
          you a report when action is needed.
        </p>

        <h2>Features</h2>
        <ul>
          {FEATURES.map((f) => (
            <li key={f.title}>
              <strong>{f.title}</strong> &mdash; {f.description}
            </li>
          ))}
        </ul>

        <h2>Getting Started</h2>
        <ol>
          <li>Open <strong>Settings</strong> to configure email recipients and notification frequency.</li>
          <li>Visit <strong>Overview</strong> to see your pack health and suggested packs.</li>
          <li>Use <strong>Packs</strong> to review installed packs and upgrade those with newer versions available.</li>
        </ol>
      </Prose>
    </div>
  );
}
