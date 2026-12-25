// Plugin wire shapes (brain/topg/plugins.py status(), detail(), start()). WP D owns these; the shared hook keeps unknown[]
// and the screens cast at their boundary (flow.ts readPlugins).

export interface PluginInfo {
  id: string;
  name: string;
  desc: string;
  connected: boolean;
  multi?: boolean;           // Google, and Slack when direct Slack is set up: several accounts
  accounts?: string[];
  account?: string;          // single account label (GitHub login, paste-URL host)
  last?: string;             // most recently signed-in account (multi)
  stamp?: number;            // changes on every sign-in (multi)
  google?: boolean;
  gh?: boolean;              // GitHub: device-code login through the gh CLI
  paste?: boolean;           // paste-URL plugin (Home Assistant)
  site?: boolean;            // login in the agent's own computer (X, Reddit, ...); present only when that computer exists
  hasClient?: boolean;
  ownApp?: boolean;          // Google or Slack with the user's own login app: it can be re-entered ("앱 다시 넣기")
  repos?: Array<[string, string]>;
  noca?: boolean;            // NOCA: installed on this Mac, not signed in to (NocaCard draws it)
  logo?: boolean;   // has its own icon (icons/<id>.svg): plugins only this install has
}

export interface PluginDetail {
  account: string;
  title: string;             // Korean source string, e.g. 리포, 도구, 채널
  items: Array<{ name: string; note: string }>;
}

// POST /api/plugins/{id}/connect answers. Exactly one shape per call.
export interface ConnectResult {
  noca?: boolean;            // NOCA: its own card does the rest
  url?: string;              // open in the default browser
  code?: string;             // GitHub device code
  needUrl?: boolean;         // paste-URL plugin: ask for the address
  needClient?: boolean;      // no login app for this service: the user makes their own (Google, Slack)
  service?: string;          // with needClient: 'google' or 'slack'
  steps?: Array<{ label: string; url: string }>;   // with needClient: pages to open, in order (Korean labels)
  redirect?: string;         // with needClient (Slack): the return address the user's Slack app must have
  vm?: boolean;              // login page opened in the agent's computer
  connected?: boolean;       // paste-URL success
}
