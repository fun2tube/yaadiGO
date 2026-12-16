// What a company can ask for on /corporate. Each one lands in the admin inbox
// with its own source, labelled Corporate, and stays with YaadiGo's own team:
// corporate enquiries are not listed in the agent lead market unless Lead
// settings says so.
export const CORPORATE_MODES = [
  { key: "offsite", source: "corporate-offsite", tab: "Team offsite", title: "Plan a team offsite or group trip" },
  { key: "mice", source: "corporate-mice", tab: "MICE / event", title: "Plan a conference, incentive trip or event" },
  { key: "desk", source: "corporate-desk", tab: "Travel desk", title: "Set up a travel desk for your company" },
];
