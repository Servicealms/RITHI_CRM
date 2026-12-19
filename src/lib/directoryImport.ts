// ---------------------------------------------------------------------------
// THE USER MASTER FROM A CSV -- the shaping the legacy Data Import panel did,
// moved here when that panel was retired (the user, 2026-12-19: "Retire the
// Data Import page" -- and, asked what should become of the two things only it
// did, "Move both to Bulk Uploads"). Pure: no Supabase, so Bulk Uploads'
// register and the checks can both import it. Accepts the clean file (name,
// reporting_manager, ...) and the raw User Master sheet (User Name, RM, Email
// ID, ...); a heading it does not know goes into `extra`.
// ---------------------------------------------------------------------------
const DIR_ALIASES: Record<string, string> = {
  name: 'name', 'user name': 'name', username: 'name', 'engineer name': 'name',
  email: 'email', 'email id': 'email', 'email-id': 'email',
  gmail: 'gmail', 'gmail id': 'gmail',
  designation: 'designation',
  reporting_manager: 'reporting_manager', rm: 'reporting_manager', 'reporting manager': 'reporting_manager',
  regional_manager: 'regional_manager', rgm: 'regional_manager', 'regional manager': 'regional_manager',
  region: 'region',
  validity: 'validity', active: 'validity',
  address: 'address', 'address line': 'address',
  city: 'city', state: 'state',
  phone: 'phone', 'contact no': 'phone', contact: 'phone', 'contact number': 'phone', mobile: 'phone',
};
export function shapeDirectoryRow(r: Record<string, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: '', email: '', gmail: '', designation: '', reporting_manager: '', regional_manager: '', region: '',
    address: '', city: '', state: '', phone: '',
  };
  const extra: Record<string, string> = {};
  let validity = 'true';
  for (const [k, v] of Object.entries(r)) {
    const col = DIR_ALIASES[k.trim().toLowerCase().replace(/\s+/g, ' ')];
    if (col === 'validity') validity = String(v ?? '');
    else if (col) out[col] = String(v ?? '').trim();
    else if (String(v ?? '').trim() !== '') extra[k.trim()] = String(v).trim();
  }
  out.validity = !/^(false|no|0|inactive)$/i.test(validity.trim() || 'true');
  out.extra = extra;
  return out;
}

/** Every row of the file, shaped; a row with no name is not a person. */
export function shapeDirectoryRows(raw: Record<string, unknown>[]): Record<string, unknown>[] {
  return raw.map((r) => shapeDirectoryRow(r as Record<string, string>)).filter((r) => r.name);
}
