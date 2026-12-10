import { isMissingTable } from '../lib/dberror';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { PageHeader, SectionCard, Drawer, Toolbar } from '../components/ui/ui';
import { DataTable, type Column } from '../components/table/DataTable';
import { useAuth } from '../lib/auth';
import { fmtLongDate, todayISO } from '../lib/format';
import { formatDayTime } from '../lib/dates';
// dd-MMM-yyyy at rest, the native picker while editing (FRS-089.1, D-064).
import { LongDateInput } from '../components/ui/LongDate';
import {
  listOwnershipTransfers, addOwnershipTransfer, listAdditionalEntries, saveAdditionalEntry,
  supabaseConfigured, type OwnershipTransfer as OT, type AdditionalEntry as AE,
  addCall, sbPartyInfo, installCallByNumber, machineCover,
  sbSearchMachines, sbProductBySerial, sbSearchParties, type MachineHit, type PartyInfo,
} from '../lib/supabase';
import { installCallFromTransfer, transferCallNumber, transferDetailsFromMachine, transferExtra, freshWarranty, type TransferDetails } from '../lib/coverspec';
import { SelectPicker } from '../components/ui/SelectPicker';
import { MachineRegisterNote } from '../components/machine/MachineRegisterNote';
import { DocPreview } from '../components/doc/DocPreview';
import { uploadToDrive, MAX_UPLOAD_BYTES } from '../lib/sheets';
import { safeUrl } from '../lib/safeUrl';

// ===========================================================================
// OWNERSHIP TRANSFER — where a machine has been, and who has it now.
//
// Product Database carries ONE party per serial: the current owner. A machine
// that changes hands used to simply overwrite it, which left "who owned this
// when that call was raised" unanswerable — a traceability gap on a medical
// device, not an inconvenience.
//
// So the MOVEMENT is the record and the machine follows it: the database fills
// in who holds it now as the "from", moves it to the new party, and lets a
// back-dated row be loaded afterwards without undoing a later one.
//
// ADDITIONAL ENTRY DETAILS sits alongside it: warranty for a machine whose Sale
// Entry was lost. It is consulted only where the Sale / Contract registers are
// silent, so loading the real paperwork later corrects it automatically.
// ===========================================================================

type Tab = 'transfers' | 'entries';

export function OwnershipTransfer() {
  const { user, can } = useAuth();
  const live = supabaseConfigured();
  const mayMove = live && can('ownership.transfer');
  const mayCover = live && can('cover.edit.entries');
  // THE INSTALLATION CALL A DEALER'S SALE WAITS FOR (the user, 2026-10-03):
  // raised from the transfer, for the customer, numbered OT-PRODUCT-SERIAL,
  // dated the transfer date. The same key that raises one from a sale.
  const mayInstall = live && can('install.create');
  const [raising, setRaising] = useState<number | null>(null);

  const [tab, setTab] = useState<Tab>('transfers');
  const [transfers, setTransfers] = useState<OT[]>([]);
  const [entries, setEntries] = useState<AE[]>([]);
  const [search, setSearch] = useState('');

  // The other half of the links on Product Database 2.0: a machine that changed
  // hands names its transfer REFERENCE there, and this opens the register on it.
  const location = useLocation();
  useEffect(() => {
    const st = location.state as { search?: string; tab?: Tab; transfer?: MachineHit } | null;
    if (!st) return;
    if (st.tab) setTab(st.tab);
    if (st.search !== undefined) setSearch(st.search);
    // FROM THE PRODUCT DATABASE'S ⇄ Transfer (2026-10-05): the drawer opens
    // with that machine picked, so only the To party and the date are left.
    if (st.transfer && st.transfer.serial && mayMove) {
      openMove();
      void chooseMachine(st.transfer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [moveForm, setMoveForm] = useState<Partial<OT> | null>(null);
  // THE MACHINE THE TRANSFER IS TAGGED TO (the user, 2026-10-05): picked from
  // the Product Database (this device's copy first), as its model AND serial,
  // with what the register says about it now. And the receiving party, picked
  // from the Party Master on this device, with its details.
  const [machine, setMachine] = useState<MachineHit | null>(null);
  const [machineRow, setMachineRow] = useState<TransferDetails | null>(null);
  const [machineErr, setMachineErr] = useState('');
  const [toInfo, setToInfo] = useState<PartyInfo | null>(null);
  // A FRESH WARRANTY FOR THE NEW OWNER (0383, the user, 2026-10-05): optional,
  // ticked per transfer; the start and months typed, the rest worked out.
  const [fresh, setFresh] = useState(false);
  // FILES KEPT WITH THE TRANSFER (0391, the user, 2026-10-06): optional; each
  // is uploaded to the "Ownership Transfers" Drive folder as it is chosen.
  type TransferFile = { name: string; url: string; at?: string; by?: string };
  const [files, setFiles] = useState<TransferFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null);
  // The transfer a row click opened, read-only (the user, 2026-12-10: "when i
  // click on OT record row, it should open the record as a drawer").
  const [openT, setOpenT] = useState<(OT & Record<string, unknown>) | null>(null);
  const attachFile = async (f: File | null) => {
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      setMsg({ tone: 'error', text: `${f.name} is larger than ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.` }); return;
    }
    setUploading(true);
    setMsg({ tone: 'info', text: `Uploading ${f.name} to Drive…` });
    const res = await uploadToDrive(f, `OT - ${machine?.serial ?? ''} - ${machine?.product ?? ''}`, 'transfer');
    setUploading(false);
    if (!res.ok || !res.url) { setMsg({ tone: 'error', text: res.error ?? 'Upload failed.' }); return; }
    setFiles((fs) => [...fs, { name: f.name, url: res.url!, at: new Date().toISOString(), by: String(user?.fullName ?? user?.email ?? '') }]);
    setMsg({ tone: 'ok', text: `${f.name} attached — it is saved with the transfer.` });
  };
  const hits = useRef(new Map<string, MachineHit>());
  const machineLabel = (h: MachineHit) => `${h.serial} · ${h.product}${h.party ? ` · ${h.party}` : ''}`;
  const openMove = () => {
    setMachine(null); setMachineRow(null); setMachineErr(''); setToInfo(null); setFresh(false); setFiles([]);
    setMoveForm({ transfer_date: todayISO() });
  };
  const pickMachine = (label: string) => chooseMachine(hits.current.get(label) ?? null);
  const chooseMachine = async (h: MachineHit | null) => {
    if (h) hits.current.set(machineLabel(h), h);
    setMachine(h); setMachineRow(null); setMachineErr('');
    if (!h) return;
    setMoveForm((f) => ({ ...(f ?? {}), serial_number: h.serial, item_name: h.product }));
    try {
      const row = await sbProductBySerial(h.serial, h.product);
      if (!row) { setMachineErr('The Product Database did not return this machine’s details.'); return; }
      setMachineRow(transferDetailsFromMachine(row));
    } catch (e) { setMachineErr(e instanceof Error ? e.message : String(e)); }
  };
  const pickTo = async (name: string) => {
    setMoveForm((f) => ({ ...(f ?? {}), to_party: name }));
    setToInfo(null);
    if (!name.trim()) return;
    try { setToInfo(await sbPartyInfo(name)); } catch { setToInfo(null); }
  };
  const [entryForm, setEntryForm] = useState<Partial<AE> | null>(null);

  const load = async () => {
    if (!live) { setMsg({ tone: 'info', text: 'Connect the database in Settings.' }); return; }
    setBusy(true);
    try {
      const [t, e] = await Promise.all([listOwnershipTransfers(), listAdditionalEntries()]);
      setTransfers(t); setEntries(e);
    } catch (err) {
      setMsg({
        tone: 'error',
        text: isMissingTable(err, 'ownership_transfers', 'product_additional_entries')
          ? 'These registers need supabase/apply/sales_contracts.sql (0072 + 0073) — run it in the SQL editor.'
          : `Could not load: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally { setBusy(false); }
  };
  useEffect(() => { void load(); /* eslint-disable-next-line */ }, []);

  const saveMove = async () => {
    if (!machine || !moveForm?.serial_number?.trim()) { setMsg({ tone: 'error', text: 'Pick the machine from the Product Database.' }); return; }
    if (!moveForm.to_party?.trim()) { setMsg({ tone: 'error', text: 'Pick the party the machine is going to from the Party Master.' }); return; }
    if (moveForm.to_party.trim().toLowerCase() === machine.party.trim().toLowerCase()) {
      setMsg({ tone: 'error', text: `${machine.serial} is already with ${machine.party}.` }); return;
    }
    const fw = fresh ? freshWarranty(moveForm.warranty_start ?? '', moveForm.warranty_months) : null;
    if (fresh) {
      if (!moveForm.warranty_start) { setMsg({ tone: 'error', text: 'Give the fresh warranty its Warranty Start Date.' }); return; }
      if (!fw?.end) { setMsg({ tone: 'error', text: 'Give the fresh warranty its Warranty Period (Months), more than 0.' }); return; }
    }
    setBusy(true);
    // FROM is the machine's current holder as the Product Database shows it,
    // and the model goes with the serial, so the database does not have to
    // guess either from the serial alone. What the register said about the
    // machine at this moment is kept in `extra`.
    const res = await addOwnershipTransfer({
      ...moveForm, item_name: machine.product, serial_number: machine.serial, from_party: machine.party,
      // Sent only when ticked; the database works out the years and the end
      // again. Unticked, it copies the sale's warranty in (0531).
      ...(fresh && fw
        ? { warranty_start: moveForm.warranty_start, warranty_months: Math.round(Number(moveForm.warranty_months)),
            warranty_years: Number(fw.years), warranty_end: fw.end }
        : { warranty_start: null, warranty_months: null, warranty_years: null, warranty_end: null }),
      ...(machineRow ? { extra: transferExtra(machineRow) } : {}),
      // THE OT NUMBER IS GIVEN BY THE DATABASE (0391); none is sent.
      reference_no: '',
      invoice_no: (moveForm.invoice_no ?? '').trim(), invoice_date: moveForm.invoice_date || null,
      attachments: files,
      recorded_by_name: user?.fullName || user?.email || '',
    } as Partial<OT>);
    setBusy(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not record the transfer.' }); return; }
    setMoveForm(null);
    setMsg({ tone: 'ok', text: `${res.otNo || 'Transfer'} recorded: ${moveForm.serial_number} moved to ${moveForm.to_party}. Product Database now shows the new owner`
      + (fresh && fw ? `, with a fresh warranty ${fmtLongDate(moveForm.warranty_start ?? '')} to ${fmtLongDate(fw.end)} numbered ${res.otNo}`
        : `, carrying the sale’s warranty numbered ${res.otNo || 'with its OT number'}`)
      + ((moveForm.invoice_no ?? '').trim() || moveForm.invoice_date ? ' and this invoice' : '') + '.' });
    await load();
  };

  const saveEntry = async () => {
    if (!entryForm?.serial_number?.trim()) { setMsg({ tone: 'error', text: 'Give the machine serial number.' }); return; }
    setBusy(true);
    const res = await saveAdditionalEntry({ ...entryForm, recorded_by_name: user?.fullName || user?.email || '' });
    setBusy(false);
    if (!res.ok) { setMsg({ tone: 'error', text: res.error ?? 'Could not save the entry.' }); return; }
    setEntryForm(null);
    setMsg({ tone: 'ok', text: `Recorded for ${entryForm.serial_number}. It shows in Product Database unless a real Sale Entry exists for that machine.` });
    await load();
  };

  const raiseInstall = async (t: OT) => {
    const callNo = transferCallNumber(t.item_name, t.serial_number);
    if (!callNo) { setMsg({ tone: 'error', text: 'This transfer names no machine model, so no installation call can be raised for it.' }); return; }
    setRaising(t.id); setMsg(null);
    try {
      // ONE OT- CALL PER MACHINE: a second press finds the first.
      const had = await installCallByNumber(callNo);
      if (had) { setMsg({ tone: 'info', text: `${callNo} already has its installation call: ${had}.` }); return; }
      if (!window.confirm(`Raise the installation call ${callNo} for ${t.to_party}, dated ${fmtLongDate(t.transfer_date) || 'the transfer date'}?`)) return;
      const [party, cover] = await Promise.all([
        sbPartyInfo(t.to_party).catch(() => null),
        machineCover(t.item_name, t.serial_number).catch(() => null),
      ]);
      const r = await addCall(installCallFromTransfer(t, party ? { city: party.city, state: party.state, engineer: party.service_engineer } : null, cover));
      setMsg(r.ok
        ? { tone: 'ok', text: `Installation call ${r.ucn ?? ''} (${callNo}) raised for ${t.to_party}.` }
        : { tone: 'error', text: `Not raised: ${r.error ?? 'the call was refused'}` });
    } catch (e) {
      setMsg({ tone: 'error', text: `Not raised: ${e instanceof Error ? e.message : String(e)}` });
    } finally { setRaising(null); }
  };

  const q = search.trim().toLowerCase();
  const visT = useMemo(() => transfers.filter((r) => !q || [r.serial_number, r.item_name, r.from_party, r.to_party, r.reference_no].some((v) => String(v ?? '').toLowerCase().includes(q))), [transfers, q]);
  const visE = useMemo(() => entries.filter((r) => !q || [r.serial_number, r.item_name, r.party_name, r.warranty_number, r.source_note].some((v) => String(v ?? '').toLowerCase().includes(q))), [entries, q]);

  const tCols: Column<OT & Record<string, unknown>>[] = [
    { key: 'serial_number', header: 'Serial', width: 130, wrap: false },
    { key: 'item_name', header: 'Machine', width: 150 },
    { key: 'from_party', header: 'From', width: 190 },
    { key: 'to_party', header: 'To', width: 190 },
    { key: 'transfer_date', header: 'Transferred', width: 120, wrap: false, render: (r) => fmtLongDate(r.transfer_date) },
    // THE DEALER IT CAME FROM (0328): the From party when the Party Master
    // types it DEALER, stamped by the database.
    { key: 'sold_through', header: 'Sold Through', width: 170, render: (r) => (r.sold_through ? String(r.sold_through) : <span className="muted">—</span>) },
    { key: 'reference_no', header: 'OT Number', width: 130 },
    { key: 'invoice_no', header: 'Invoice No', width: 130, render: (r) => (r.invoice_no ? String(r.invoice_no) : <span className="muted">—</span>) },
    { key: 'invoice_date', header: 'Invoice Date', width: 120, wrap: false, render: (r) => (r.invoice_date ? fmtLongDate(r.invoice_date) : <span className="muted">—</span>) },
    { key: 'attachments', header: 'Files', width: 170, sortable: false,
      render: (r) => {
        const fs = Array.isArray(r.attachments) ? r.attachments : [];
        return fs.length
          ? <div className="row" style={{ flexWrap: 'wrap', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              {fs.map((f) => <button key={f.url} className="btn btn-ghost btn-sm" onClick={() => setPreview({ url: f.url, title: `${r.reference_no} — ${f.name}` })}>📄 {f.name}</button>)}
            </div>
          : <span className="muted">—</span>;
      } },
    // Every transfer carries a warranty since 0531: the sale's, or a fresh one.
    { key: 'warranty_start', header: 'Warranty', width: 210, wrap: false,
      render: (r) => (r.warranty_start
        ? `${fmtLongDate(r.warranty_start)} → ${fmtLongDate(r.warranty_end ?? '')}`
        : <span className="muted">—</span>) },
    { key: 'reason', header: 'Reason', width: 160 },
    { key: 'document_url', header: 'Document', width: 110, render: (r) => (r.document_url ? <a href={safeUrl(r.document_url)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>open</a> : <span className="muted">—</span>) },
    { key: 'recorded_by_name', header: 'Recorded By', width: 150 },
    // What a one-time correction changed (0547), blank where none did.
    { key: 'correction_note', header: 'Correction Note', width: 320, render: (r) => (r.correction_note ? String(r.correction_note) : <span className="muted">—</span>) },
    ...(mayInstall ? [{ key: '_inst', header: 'Installation call', width: 170, sortable: false, wrap: false,
      render: (r: OT & Record<string, unknown>) => (
        <button className="btn btn-sm" disabled={raising !== null} onClick={(e) => { e.stopPropagation(); void raiseInstall(r); }}
          title={`Raise ${transferCallNumber(r.item_name, r.serial_number) || 'the installation call'} for ${r.to_party}, dated the transfer date`}>
          {raising === r.id ? 'Raising…' : '+ Installation call'}
        </button>) } as Column<OT & Record<string, unknown>>] : []),
  ];

  const eCols: Column<AE & Record<string, unknown>>[] = [
    { key: 'serial_number', header: 'Serial', width: 130, wrap: false },
    { key: 'item_name', header: 'Machine', width: 150 },
    { key: 'warranty_number', header: 'Warranty / Invoice', width: 160 },
    { key: 'warranty_start', header: 'From', width: 110, wrap: false, render: (r) => fmtLongDate(r.warranty_start) },
    { key: 'warranty_end', header: 'To', width: 110, wrap: false, render: (r) => fmtLongDate(r.warranty_end) },
    { key: 'contract_number', header: 'Contract', width: 130 },
    { key: 'contract_type', header: 'Type', width: 90 },
    { key: 'source_note', header: 'Where it came from', width: 240 },
    { key: 'recorded_by_name', header: 'Recorded By', width: 150 },
  ];

  const F = ({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) => (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}
    </label>
  );

  return (
    <div>
      <PageHeader
        onRefresh={() => void load()}
        refreshing={busy}
        title="Ownership Transfer" icon="🔁"
        subtitle="Where each machine has been, and the warranty details recovered for machines whose paperwork was lost."
        count={tab === 'transfers' ? visT.length : visE.length}
        actions={
          tab === 'transfers'
            ? mayMove && <button className="btn btn-primary" onClick={openMove}>＋ Record a transfer</button>
            : mayCover && <button className="btn btn-primary" onClick={() => setEntryForm({})}>＋ Add entry details</button>
        }
      />

      {msg && (
        <div className={`sheet-banner sheet-banner-${msg.tone}`}>
          <span>{msg.text}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setMsg(null)}>✕</button>
        </div>
      )}

      <div className="row" style={{ gap: 8, marginBottom: 8 }}>
        <button className={`btn btn-sm ${tab === 'transfers' ? 'btn-primary' : ''}`} onClick={() => setTab('transfers')}>🔁 Transfers ({transfers.length})</button>
        <button className={`btn btn-sm ${tab === 'entries' ? 'btn-primary' : ''}`} onClick={() => setTab('entries')}>📄 Additional Entry Details ({entries.length})</button>
      </div>

      <SectionCard title={tab === 'transfers' ? 'Ownership movements' : 'Recovered warranty / contract details'}>
        <p className="muted" style={{ marginTop: 0 }}>
          {tab === 'transfers'
            ? 'Leave “From” blank and it is filled in from whoever holds the machine now — which is what makes a historical list loadable in date order. Product Database follows the LATEST transfer, so a back-dated row loaded afterwards does not undo a later one. Calls already raised keep the party they were raised under: they happened under the old owner.'
            : 'For a machine whose Sale Entry was lost. These details are used only where the Sale and Contract registers are silent — load the real paperwork later and it wins automatically, while this stays on record. Say where the detail came from: a recovered date with no provenance is an assertion, not evidence.'}
        </p>

        {tab === 'transfers' ? (
          <DataTable<OT & Record<string, unknown>>
            columns={tCols} rows={visT as (OT & Record<string, unknown>)[]} getRowId={(r) => String(r.id)}
            onRowClick={(r) => setOpenT(r)}
            storageKey="ownership-transfers" rowsBeforeScroll={14} dense
            emptyText={busy ? 'Loading…' : 'No transfers recorded.'}
            toolbar={<Toolbar>
              <input className="input" placeholder="Search serial, party, reference…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </Toolbar>}
          />
        ) : (
          <DataTable<AE & Record<string, unknown>>
            columns={eCols} rows={visE as (AE & Record<string, unknown>)[]} getRowId={(r) => String(r.id)}
            storageKey="additional-entries" rowsBeforeScroll={14} dense
            emptyText={busy ? 'Loading…' : 'Nothing recorded.'}
            toolbar={<Toolbar>
              <input className="input" placeholder="Search serial, warranty, source…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </Toolbar>}
          />
        )}
      </SectionCard>

      <Drawer open={!!moveForm} onClose={() => setMoveForm(null)} title="Record an ownership transfer">
        {moveForm && (
          <div className="rep-form">
            {/* WHAT THIS DEVICE HOLDS (the user, 2026-10-05: "Here also we need
                the Cached Product Database, Cached Party Master"): both pickers
                below read these copies first, and each can be downloaded alone. */}
            <MachineRegisterNote />
            <div className="field-label" style={{ opacity: 0.75 }}>Machine</div>
            <F label="Machine — serial, model, current party *" hint="From the Product Database (this device’s copy first). Type part of the serial.">
              <SelectPicker value={machine ? machineLabel(machine) : ''} placeholder="— find the machine by serial —"
                options={machine ? [machineLabel(machine)] : []}
                onSearch={async (term) => {
                  const found = await sbSearchMachines('', term, 50);
                  found.forEach((h) => hits.current.set(machineLabel(h), h));
                  return found.map(machineLabel);
                }}
                onChange={(v) => void pickMachine(v)}
                emptyHint="Machines come from the Product Database. Type more of the serial to narrow the list." />
            </F>
            {machineErr && <div className="sheet-banner sheet-banner-error"><span>{machineErr}</span></div>}
            {machine && <DetailBlock title="From — the current details" rows={machineRow?.from ?? [['Party Name', machine.party]]} />}
            {machineRow && <DetailBlock title="Sale Entry" rows={machineRow.sale} />}
            {machineRow && <DetailBlock title="Warranty" rows={machineRow.warranty} />}
            <div className="field-label" style={{ opacity: 0.75, marginTop: 8 }}>To</div>
            <F label="To party *" hint="From the Party Master on this device. A party not on the Party Master has to be added there first.">
              <SelectPicker value={moveForm.to_party ?? ''} placeholder="— find the party —"
                options={moveForm.to_party ? [moveForm.to_party] : []}
                onSearch={(term) => sbSearchParties(term, 50)}
                onChange={(v) => void pickTo(v)}
                emptyHint="Parties come from the Party Master." />
            </F>
            {toInfo && <DetailBlock title="To — from the Party Master" rows={[
              ['Address', toInfo.address], ['City', toInfo.city], ['State', toInfo.state],
              ['Type', toInfo.party_type], ['Service Engineer', toInfo.service_engineer],
            ]} />}
            <F label="Transfer date"><LongDateInput value={moveForm.transfer_date ?? ''} onChange={(v) => setMoveForm({ ...moveForm, transfer_date: v })} /></F>
            {/* THE OT NUMBER IS GIVEN ON SAVE (0391, the user, 2026-10-06: "OT
                Number should be Auto Generated"), continuing the OTnnnn series. */}
            <F label="OT Number" hint="Given automatically when the transfer is saved — the next after the highest on file.">
              <input className="input" value="" placeholder="Given on save" readOnly disabled />
            </F>
            {/* THE NEW OWNER'S INVOICE (0391): optional; shown on the Product
                Database for the machine when dated on or after the sale's. */}
            <F label="Invoice No" hint="The invoice for this hand-over. Shown on the Product Database for the machine.">
              <input className="input" value={moveForm.invoice_no ?? ''} onChange={(e) => setMoveForm({ ...moveForm, invoice_no: e.target.value })} />
            </F>
            <F label="Invoice Date">
              <LongDateInput value={moveForm.invoice_date ?? ''} onChange={(v) => setMoveForm({ ...moveForm, invoice_date: v || null })} />
            </F>
            {/* A FRESH WARRANTY FOR THE NEW OWNER (0383): optional, and worked out
                as Warranty Entry does -- start and months typed, years and end
                following. The machine wears it; the original sale is untouched. */}
            <label className="row" style={{ gap: 6, alignItems: 'center', margin: '8px 0 4px' }}>
              <input type="checkbox" checked={fresh}
                onChange={(e) => {
                  setFresh(e.target.checked);
                  if (e.target.checked && !moveForm.warranty_start)
                    setMoveForm({ ...moveForm, warranty_start: moveForm.transfer_date ?? todayISO() });
                }} />
              <span>Give the new owner a fresh warranty</span>
            </label>
            {/* UNTICKED, THE SALE'S WARRANTY IS CARRIED (0531, the user,
                2026-12-10: "When unticked - Copy the details that are there in
                SA Entry to OT"). The database copies it, so the form, the upload
                and the API all do the same. */}
            {!fresh && (
              <div className="muted" style={{ fontSize: 12, margin: '0 0 8px' }}>
                Unticked, the transfer carries the machine’s Warranty Sale Entry — its start date, period and PM visits — numbered with this transfer’s OT number.
              </div>
            )}
            {fresh && (() => {
              const fw = freshWarranty(moveForm.warranty_start ?? '', moveForm.warranty_months);
              return (
                <div className="req-act-sec" style={{ margin: '0 0 8px' }}>
                  <div className="field-label">Fresh warranty</div>
                  <F label="Warranty Start Date *">
                    <LongDateInput value={moveForm.warranty_start ?? ''} onChange={(v) => setMoveForm({ ...moveForm, warranty_start: v })} />
                  </F>
                  <F label="Warranty Period (in Months) *">
                    <input className="input" type="number" min={1} step={1} value={moveForm.warranty_months ?? ''}
                      onChange={(e) => setMoveForm({ ...moveForm, warranty_months: e.target.value === '' ? null : Number(e.target.value) })} />
                  </F>
                  <F label="Warranty Period (in Years) · the months above">
                    <input className="input" value={fw.years} readOnly disabled />
                  </F>
                  <F label="Warranty End Date · Warranty Start + Period (months)">
                    <input className="input" value={fw.end ? fmtLongDate(fw.end) : ''} readOnly disabled />
                  </F>
                </div>
              );
            })()}
            <F label="Reason"><input className="input" value={moveForm.reason ?? ''} onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })} /></F>
            <F label="Document link"><input className="input" value={moveForm.document_url ?? ''} onChange={(e) => setMoveForm({ ...moveForm, document_url: e.target.value })} /></F>
            <F label="Files (optional)" hint="Important papers for this transfer — the hand-over letter, invoice copy, NOC. Saved to the Ownership Transfers folder in Drive.">
              <div>
                {files.map((f) => (
                  <div key={f.url} className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 4 }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreview({ url: f.url, title: f.name })}>📄 {f.name}</button>
                    <button type="button" className="btn btn-sm" disabled={busy}
                      onClick={() => setFiles((fs) => fs.filter((x) => x.url !== f.url))}>Remove</button>
                  </div>
                ))}
                <label className="btn btn-sm" style={{ display: 'inline-block' }}>
                  {uploading ? 'Uploading…' : '⤴ Attach a file'}
                  <input type="file" style={{ display: 'none' }} disabled={uploading || busy || !machine}
                    onChange={(e) => { void attachFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
                </label>
                {!machine && <span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>Pick the machine first.</span>}
              </div>
            </F>
            <F label="Remarks"><textarea className="input" rows={2} value={moveForm.remarks ?? ''} onChange={(e) => setMoveForm({ ...moveForm, remarks: e.target.value })} /></F>
            <div className="rep-actions">
              <button className="btn" onClick={() => setMoveForm(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={busy || uploading} onClick={() => void saveMove()}>{busy ? 'Saving…' : 'Record the transfer'}</button>
            </div>
          </div>
        )}
      </Drawer>

      <Drawer open={!!openT} onClose={() => setOpenT(null)} width={720}
        title={openT ? `${String(openT.reference_no || 'Transfer')} · ${String(openT.item_name ?? '')} ${String(openT.serial_number ?? '')}` : ''}>
        {openT && <TransferRecord r={openT} onFile={(f) => setPreview({ url: f.url, title: `${openT.reference_no} — ${f.name}` })} />}
      </Drawer>

      {preview && <DocPreview url={preview.url} title={preview.title} onClose={() => setPreview(null)} />}

      <Drawer open={!!entryForm} onClose={() => setEntryForm(null)} title="Additional entry details">
        {entryForm && (
          <div className="rep-form">
            <F label="Machine serial number *" hint="One entry per machine — saving again corrects the existing one.">
              <input className="input" value={entryForm.serial_number ?? ''} onChange={(e) => setEntryForm({ ...entryForm, serial_number: e.target.value })} />
            </F>
            <F label="Warranty / invoice number"><input className="input" value={entryForm.warranty_number ?? ''} onChange={(e) => setEntryForm({ ...entryForm, warranty_number: e.target.value })} /></F>
            <F label="Warranty start"><LongDateInput value={entryForm.warranty_start ?? ''} onChange={(v) => setEntryForm({ ...entryForm, warranty_start: v })} /></F>
            <F label="Warranty end"><LongDateInput value={entryForm.warranty_end ?? ''} onChange={(v) => setEntryForm({ ...entryForm, warranty_end: v })} /></F>
            <F label="Contract number"><input className="input" value={entryForm.contract_number ?? ''} onChange={(e) => setEntryForm({ ...entryForm, contract_number: e.target.value })} /></F>
            <F label="Contract type"><input className="input" value={entryForm.contract_type ?? ''} onChange={(e) => setEntryForm({ ...entryForm, contract_type: e.target.value })} /></F>
            <F label="Contract start"><LongDateInput value={entryForm.contract_start ?? ''} onChange={(v) => setEntryForm({ ...entryForm, contract_start: v })} /></F>
            <F label="Contract end"><LongDateInput value={entryForm.contract_end ?? ''} onChange={(v) => setEntryForm({ ...entryForm, contract_end: v })} /></F>
            <F label="Where this came from" hint="The customer's invoice copy, an old sale register, an engineer's file…">
              <input className="input" value={entryForm.source_note ?? ''} onChange={(e) => setEntryForm({ ...entryForm, source_note: e.target.value })} />
            </F>
            <F label="Document link"><input className="input" value={entryForm.document_url ?? ''} onChange={(e) => setEntryForm({ ...entryForm, document_url: e.target.value })} /></F>
            <div className="rep-actions">
              <button className="btn" onClick={() => setEntryForm(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={busy} onClick={() => void saveEntry()}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

/** ONE TRANSFER, every field it carries, read-only — what a row click opens.
 *  Empty fields are left out rather than shown as a wall of dashes; the
 *  AppSheet export's own columns (0531) are kept in a section of their own so
 *  they are not read as RITHI's decisions. */
function TransferRecord({ r, onFile }: { r: Record<string, unknown>; onFile: (f: { name: string; url: string }) => void }) {
  const s = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());
  const DATE_KEYS = /(_date|_start|_end)$/;
  const show = (k: string) => {
    const v = s(r[k]);
    if (!v) return '';
    if (k === 'transferred_at' || k === 'created_at' || k === 'updated_at') return formatDayTime(v);
    return DATE_KEYS.test(k) ? fmtLongDate(v) : v;
  };
  const section = (title: string, fields: [string, string][]) => {
    const rows = fields.filter(([k]) => show(k));
    if (!rows.length) return null;
    return (
      <SectionCard title={title}>
        <div className="rep-grid">
          {rows.map(([k, label]) => (
            <div key={k} className="rep-field">
              <span className="field-label muted">{label}</span>
              <span style={{ wordBreak: 'break-word' }}>{show(k)}</span>
            </div>
          ))}
        </div>
      </SectionCard>
    );
  };
  const files = Array.isArray(r.attachments) ? (r.attachments as { name: string; url: string }[]) : [];
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {section('The transfer', [
        ['reference_no', 'OT number'], ['transfer_date', 'Transfer date'], ['transferred_at', 'Timestamp'],
        ['item_name', 'Machine'], ['serial_number', 'Serial'], ['from_party', 'From'], ['to_party', 'To'],
        ['sold_through', 'Sold through'], ['reason', 'Reason'], ['remarks', 'Remarks'],
        ['invoice_no', 'Invoice no.'], ['invoice_date', 'Invoice date'],
        ['recorded_by_name', 'Recorded by'], ['created_at', 'Entered on'],
      ])}
      {section('Warranty it carries', [
        ['warranty_start', 'From'], ['warranty_end', 'To'], ['warranty_months', 'Period (months)'],
        ['warranty_years', 'Period (years)'], ['pm_visits', 'PM visits'], ['sa_number', 'SA number'],
      ])}
      {section('As in the AppSheet export', [
        ['priority', 'Priority'], ['item_details_long', 'Item details long'], ['item_details', 'Item details'],
        ['item_code', 'Item code'], ['product_details', 'Product details'], ['export_sold_through', 'Sold through'],
        ['export_warranty_start', 'Warranty start date'], ['export_warranty_years', 'Warranty period (years)'],
        ['export_warranty_end', 'Warranty end date'], ['export_warranty_months', 'Warranty period (months)'],
        ['sa_start_date', 'Start date (SA)'], ['sa_period_years', 'Period (SA)'], ['sa_end_date', 'End date (SA)'],
        ['check1', 'Check1'], ['check2', 'Check2'], ['state', 'State'], ['city', 'City'], ['engineer', 'Engineer'],
        ['inst_call', 'INST call'], ['source_added_by', 'Added by'],
      ])}
      {(files.length > 0 || s(r.document_url)) && (
        <SectionCard title="Files">
          <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
            {files.map((f) => <button key={f.url} className="btn btn-ghost btn-sm" onClick={() => onFile(f)}>📄 {f.name}</button>)}
            {s(r.document_url) && <a className="btn btn-ghost btn-sm" href={safeUrl(s(r.document_url))} target="_blank" rel="noreferrer">Document ↗</a>}
          </div>
        </SectionCard>
      )}
    </div>
  );
}

/** Details read from a register, shown and not edited: the label and the value,
 *  with a dash where the register has nothing. */
function DetailBlock({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <div className="req-act-sec" style={{ margin: '4px 0 8px' }}>
      <div className="field-label">{title}</div>
      <div className="rep-grid">
        {rows.map(([k, v]) => (
          <div key={k} className="rep-field">
            <span className="field-label muted">{k}</span>
            <span>{k.endsWith('Date') && v ? fmtLongDate(v) : (v || <span className="muted">—</span>)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
