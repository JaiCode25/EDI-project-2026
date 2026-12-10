import React, { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Mail,
  Send,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Save,
  RefreshCw,
  ShieldAlert,
  Loader2,
  FileText,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';
import { useToast } from '../components/ToastProvider';

const STATUS_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'sent', label: 'Sent' },
  { id: 'failed', label: 'Failed' },
  { id: 'pending', label: 'Pending / Draft' },
  { id: 'dry_run', label: 'Dry Run' },
];

function EmailStatusBadge({ status }) {
  const key = String(status || 'draft').toLowerCase();
  if (key === 'sent') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <CheckCircle2 className="w-3 h-3" />
        Sent
      </span>
    );
  }
  if (key === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
        <XCircle className="w-3 h-3" />
        Failed
      </span>
    );
  }
  if (key === 'dry_run') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
        <CheckCircle2 className="w-3 h-3" />
        Dry Run
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
      <Clock className="w-3 h-3" />
      Pending
    </span>
  );
}

export default function EmailCenter() {
  const location = useLocation();
  const { addToast } = useToast();

  const [drafts, setDrafts] = useState([]);
  const [selectedDraft, setSelectedDraft] = useState(null);
  const [emailConfig, setEmailConfig] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [creatingFromState, setCreatingFromState] = useState(false);

  // Editable form state
  const [recipientEmail, setRecipientEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [requestedResolution, setRequestedResolution] = useState('replacement');
  const [confirmSendChecked, setConfirmSendChecked] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const populateEditor = (draft) => {
    setSelectedDraft(draft);
    setRecipientEmail(draft?.recipient_email || '');
    setSubject(draft?.subject || '');
    setBodyText(draft?.body_text || '');
    setRequestedResolution(draft?.requested_resolution || 'replacement');
    setConfirmSendChecked(false);
    setErrorMsg(null);
  };

  const loadDrafts = useCallback(async () => {
    setLoading(true);
    try {
      const [list, cfg] = await Promise.all([
        verificationApi.listComplaintDrafts({ status: statusFilter, search: searchQuery }),
        verificationApi.getEmailConfig().catch(() => null),
      ]);
      setDrafts(list);
      if (cfg) setEmailConfig(cfg);
      if (list.length > 0 && !selectedDraft) {
        populateEditor(list[0]);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load email history.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    loadDrafts();
  }, [loadDrafts]);

  // If navigated with complaintFindings from VerificationResults or DemoScenarios, create a draft
  useEffect(() => {
    const findings = location.state?.complaintFindings;
    if (!findings) return;

    let cancelled = false;
    const generate = async () => {
      setCreatingFromState(true);
      try {
        const created = await verificationApi.createComplaintFromFindings(findings);
        if (!cancelled) {
          addToast('Complaint email draft generated from verification findings.', 'success');
          setDrafts((prev) => [created, ...prev.filter((d) => d.draft_id !== created.draft_id)]);
          populateEditor(created);
        }
      } catch (err) {
        if (!cancelled) {
          addToast(err.message || 'Failed to generate complaint draft.', 'error');
        }
      } finally {
        if (!cancelled) setCreatingFromState(false);
      }
    };
    generate();
    return () => {
      cancelled = true;
    };
  }, [location.state]);

  const handleSaveDraft = async () => {
    if (!selectedDraft) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await verificationApi.updateComplaintDraft(selectedDraft.draft_id, {
        recipient_email: recipientEmail,
        subject,
        body_text: bodyText,
        requested_resolution: requestedResolution,
      });
      setDrafts((prev) => prev.map((d) => (d.draft_id === updated.draft_id ? updated : d)));
      populateEditor(updated);
      addToast('Email draft saved.', 'success');
    } catch (err) {
      const msg = err.message || 'Failed to save draft.';
      setErrorMsg(msg);
      addToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendEmail = async () => {
    if (!selectedDraft) return;
    if (!confirmSendChecked) {
      setErrorMsg('Please confirm that you have reviewed the recipient, subject, and body before sending.');
      return;
    }

    setSending(true);
    setErrorMsg(null);
    try {
      // Save latest edits first
      const updated = await verificationApi.updateComplaintDraft(selectedDraft.draft_id, {
        recipient_email: recipientEmail,
        subject,
        body_text: bodyText,
        requested_resolution: requestedResolution,
      });

      const sendRes = await verificationApi.sendComplaintDraft(
        updated.draft_id,
        true,
        `send-${updated.draft_id}-${Date.now()}`
      );

      const refreshed = await verificationApi.getComplaintDraft(updated.draft_id);
      setDrafts((prev) => prev.map((d) => (d.draft_id === refreshed.draft_id ? refreshed : d)));
      populateEditor(refreshed);

      if (sendRes.delivery_status === 'failed') {
        addToast(sendRes.message || 'Email sending failed.', 'error');
        setErrorMsg(sendRes.message);
      } else if (sendRes.delivery_status === 'dry_run') {
        addToast('Dry-run completed (SMTP disabled). Configure SMTP env vars for live delivery.', 'warning');
      } else {
        addToast(`Complaint email sent to ${sendRes.recipient_email}.`, 'success');
      }
    } catch (err) {
      const msg = err.message || 'Failed to send complaint email.';
      setErrorMsg(msg);
      addToast(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* SMTP Configuration Status Banner */}
      {emailConfig && (
        <div
          className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            emailConfig.smtp_configured
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {emailConfig.smtp_configured
                  ? `Live SMTP Enabled (${emailConfig.smtp_host}:${emailConfig.smtp_port})`
                  : 'SMTP Delivery in Dry-Run Mode (Live SMTP Not Configured)'}
              </p>
              <p className="mt-0.5 opacity-90">
                {emailConfig.smtp_configured
                  ? `Sender: ${emailConfig.sender_email}`
                  : 'Configure COMPLAINT_EMAIL_ENABLED=true, COMPLAINT_EMAIL_PROVIDER=smtp, COMPLAINT_SMTP_HOST, COMPLAINT_SMTP_PORT, COMPLAINT_SMTP_USERNAME, COMPLAINT_SMTP_PASSWORD, and COMPLAINT_EMAIL_FROM in backend/.env to transmit real emails.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadDrafts}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/80 hover:bg-white border border-current/20 font-semibold shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      )}

      {creatingFromState && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-semibold flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Generating complaint email draft from verification findings...</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Email History List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-600" />
                <span>Email History ({drafts.length})</span>
              </h3>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search recipient, subject, order ID..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    statusFilter === f.id
                      ? 'bg-[#0B162C] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {loading && drafts.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">Loading email records...</div>
            ) : drafts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-700">No email records found</p>
                <p className="text-[11px] text-slate-400">
                  Run a verification or demo scenario with a discrepancy to generate a complaint email draft.
                </p>
              </div>
            ) : (
              drafts.map((d) => {
                const isSelected = selectedDraft?.draft_id === d.draft_id;
                return (
                  <button
                    key={d.draft_id}
                    type="button"
                    onClick={() => populateEditor(d)}
                    className={`w-full text-left p-4 transition-colors hover:bg-slate-50 ${
                      isSelected ? 'bg-blue-50/70 border-l-4 border-l-blue-600' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {d.recipient_email || 'Recipient not set'}
                      </span>
                      <EmailStatusBadge status={d.delivery_status} />
                    </div>
                    <p className="text-xs text-slate-700 font-medium line-clamp-1 mb-1">
                      {d.subject}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                      <span>{d.order_reference || d.verification_session_id?.slice(0, 10) || 'Direct'}</span>
                      <span>{new Date(d.sent_at || d.created_at).toLocaleString()}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Email Detail & Editor */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          {!selectedDraft ? (
            <div className="py-20 text-center space-y-2">
              <Mail className="w-10 h-10 text-slate-300 mx-auto" />
              <h4 className="font-bold text-slate-800 text-sm">Select an Email Record</h4>
              <p className="text-xs text-slate-500">
                Choose an email from the history list to review, edit, or confirm sending.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900 text-base">Complaint Email Review & Editor</h3>
                    <EmailStatusBadge status={selectedDraft.delivery_status} />
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                    Draft ID: {selectedDraft.draft_id}
                    {selectedDraft.order_reference ? ` • Order: ${selectedDraft.order_reference}` : ''}
                  </p>
                </div>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Recipient Email Address
                  </label>
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="support@retailer.com"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Requested Resolution
                  </label>
                  <select
                    value={requestedResolution}
                    onChange={(e) => setRequestedResolution(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="replacement">Replacement</option>
                    <option value="refund">Full Refund</option>
                    <option value="missing_item_refund">Missing Item Refund</option>
                    <option value="other">Other Investigation</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email Body (Editable)
                </label>
                <textarea
                  rows={13}
                  value={bodyText}
                  onChange={(e) => setBodyText(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Attached Video / Evidence */}
              {(selectedDraft.attached_evidence_filenames?.length > 0 || selectedDraft.warnings?.length > 0) && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                  {selectedDraft.attached_evidence_filenames?.length > 0 && (
                    <div className="flex items-center gap-2 text-slate-700">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>
                        <span className="font-semibold">Attached Evidence:</span>{' '}
                        <span className="font-mono">{selectedDraft.attached_evidence_filenames.join(', ')}</span>
                      </span>
                    </div>
                  )}
                  {selectedDraft.warnings?.length > 0 && (
                    <div className="text-amber-700 text-[11px] space-y-0.5">
                      {selectedDraft.warnings.map((w, idx) => (
                        <p key={idx}>• {w}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Explicit Confirmation Gate */}
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmSendChecked}
                  onChange={(e) => setConfirmSendChecked(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  I have reviewed the recipient address, subject, and evidence details, and I explicitly confirm sending this complaint email.
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={saving || sending}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Save Changes</span>
                </button>

                <button
                  type="button"
                  onClick={handleSendEmail}
                  disabled={sending || !confirmSendChecked}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{sending ? 'Sending...' : 'Send Complaint Email'}</span>
                </button>
              </div>

              {/* Delivery Attempts Log */}
              {selectedDraft.delivery_attempts && selectedDraft.delivery_attempts.length > 0 && (
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Delivery Attempts ({selectedDraft.delivery_attempts.length})
                  </h4>
                  <div className="space-y-1.5">
                    {selectedDraft.delivery_attempts.map((att, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] flex items-center justify-between gap-2"
                      >
                        <span className="text-slate-700 truncate">{att.message}</span>
                        <EmailStatusBadge status={att.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
