import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  HelpCircle,
  FileText,
  ScanBarcode,
  Layers,
  Tag,
  ShieldAlert,
  ArrowRight,
  Film,
  Sparkles,
  Info,
  Scale,
  Mail,
} from 'lucide-react';
import StatusBadge from '../components/StatusBadge';
import ConfidenceMeter from '../components/ConfidenceMeter';
import { verificationApi } from '../api/verificationApi';

export default function VerificationResults() {
  const location = useLocation();
  const navigate = useNavigate();

  const [analysis, setAnalysis] = useState(location.state?.analysis || null);
  const [loading, setLoading] = useState(!analysis);

  useEffect(() => {
    if (!analysis) {
      const loadRecent = async () => {
        setLoading(true);
        try {
          const list = await verificationApi.listVideoEvidence();
          if (list && list.length > 0) {
            setAnalysis(list[0]);
          }
        } catch (err) {
          console.error(err);
        } finally {
          setLoading(false);
        }
      };
      loadRecent();
    }
  }, [analysis]);

  if (loading) {
    return (
      <div className="py-24 text-center">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <h3 className="font-bold text-slate-800 text-base">Loading Verification Components...</h3>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-12 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h3 className="text-lg font-bold text-slate-900">No Verification Results</h3>
        <p className="text-xs text-slate-500">
          Run an unboxing video or label analysis to generate multi-channel verification results.
        </p>
        <Link
          to="/verify"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-semibold shadow-sm hover:bg-blue-700"
        >
          <span>New Verification</span>
        </Link>
      </div>
    );
  }

  const ver = analysis.verification || {};
  const prepared = analysis.prepared_report;

  if (prepared && prepared.is_prepared_demo) {
    const orderInfo = prepared.order_information || {};
    const qrInfo = prepared.qr_verification || {};
    const prodInfo = prepared.product_verification || {};
    const condInfo = prepared.package_and_condition || {};
    const dispute = prepared.dispute_assessment || {};

    return (
      <div className="max-w-5xl mx-auto space-y-6 animate-in fade-in">
        {/* Top Header Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shadow-inner">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                    Verification Results
                  </h1>
                  <StatusBadge status={prodInfo.product_match_status || ver.overall_result || 'COMPLETED'} />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {orderInfo.product || prepared.associated_product}
                  {orderInfo.order_id ? ` • Order ${orderInfo.order_id}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {analysis.selected_frames > 0 && (
                <button
                  onClick={() =>
                    navigate('/evidence', {
                      state: { analysis, videoLocalUrl: location.state?.videoLocalUrl },
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors"
                >
                  <Film className="w-4 h-4" />
                  <span>Inspect Video Frames ({analysis.selected_frames})</span>
                </button>
              )}

              {prepared.email_eligible && (
                <button
                  onClick={() =>
                    navigate('/emails', {
                      state: {
                        complaintFindings: {
                          platform: orderInfo.platform || undefined,
                          courier: orderInfo.courier || undefined,
                          order_id: orderInfo.order_id || undefined,
                          tracking_number: orderInfo.awb_tracking_number || undefined,
                          expected_product: prodInfo.expected_product || orderInfo.product || undefined,
                          detected_product: prodInfo.product_observed || undefined,
                          expected_quantity: orderInfo.quantity ?? 1,
                          detected_quantity: ver.detected_quantity ?? 1,
                          qr_verification_result: qrInfo.status || 'VERIFIED',
                          video_verification_summary: prodInfo.explanation || prepared.final_recommendation,
                          package_condition: condInfo.package_condition || undefined,
                          discrepancies: prodInfo.explanation ? [prodInfo.explanation] : [],
                          warnings: condInfo.evidence_limitations || [],
                          uploaded_video_filename: analysis.uploaded_video_filename || undefined,
                          original_video_filename: analysis.original_video_filename || undefined,
                        },
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors"
                >
                  <Mail className="w-4 h-4" />
                  <span>Prepare Complaint Email</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Order Information & QR / Shipping-Label Verification */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <h2 className="font-bold text-slate-900 text-sm">Order Information</h2>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 col-span-2">
                <span className="text-slate-400 block text-[10px]">Selected Product</span>
                <span className="font-semibold text-slate-900">{orderInfo.product || 'Not provided'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">Platform</span>
                <span className="font-semibold text-slate-800">{orderInfo.platform || 'Not provided'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">Courier</span>
                <span className="font-semibold text-slate-800">{orderInfo.courier || 'Not provided'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">Order ID</span>
                <span className="font-mono font-semibold text-slate-800 break-all">{orderInfo.order_id || 'Not provided'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">AWB / Tracking</span>
                <span className="font-mono font-semibold text-slate-800 break-all">{orderInfo.awb_tracking_number || 'Not provided'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">PIN Code</span>
                <span className="font-mono font-semibold text-slate-800">{orderInfo.pin_code || 'Not provided'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">Quantity</span>
                <span className="font-mono font-semibold text-slate-800">{orderInfo.quantity ?? 1}</span>
              </div>
              {orderInfo.model_colour && (
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100 col-span-2">
                  <span className="text-slate-400 block text-[10px]">Colour / Model</span>
                  <span className="font-semibold text-slate-800">{orderInfo.model_colour}</span>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <ScanBarcode className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-bold text-slate-900 text-sm">QR / Shipping-Label Verification</h2>
                  <p className="text-[11px] text-slate-500">Order & product label association</p>
                </div>
              </div>
              <StatusBadge status={qrInfo.status || 'VERIFIED'} />
            </div>

            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 font-medium">
              {qrInfo.product_matches_selected
                ? 'QR and shipping label match the selected product.'
                : 'QR record does not match the selected product.'}
            </div>

            {Array.isArray(qrInfo.field_findings) && qrInfo.field_findings.length > 0 && (
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {qrInfo.field_findings.map((finding, idx) => (
                  <li key={idx}>{finding}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* C. Product Verification & D. Package and Condition Assessment */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Tag className="w-5 h-5" />
                </div>
                <h2 className="font-bold text-slate-900 text-sm">Product Verification</h2>
              </div>
              <StatusBadge status={prodInfo.product_match_status || 'UNCERTAIN'} />
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">Expected Product</span>
                <span className="font-semibold text-slate-900">{prodInfo.expected_product || 'Not provided'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                <span className="text-slate-400 block text-[10px]">Actual Product Observed</span>
                <span className="font-semibold text-slate-900">{prodInfo.product_observed || 'Not provided'}</span>
              </div>
              <p className="text-slate-700 leading-relaxed pt-1">{prodInfo.explanation}</p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <h2 className="font-bold text-slate-900 text-sm">Package & Condition Assessment</h2>
            </div>

            <div className="space-y-2 text-xs text-slate-700">
              <p><span className="font-semibold text-slate-900">Package Condition:</span> {condInfo.package_condition}</p>
              <p><span className="font-semibold text-slate-900">Visible Damage:</span> {condInfo.visible_damage_findings}</p>
              <p><span className="font-semibold text-slate-900">Opening / Tampering:</span> {condInfo.opening_tampering_observations}</p>
              <p><span className="font-semibold text-slate-900">Evidence Coverage:</span> {condInfo.evidence_continuity_and_coverage}</p>
              {condInfo.evidence_confidence && (
                <p><span className="font-semibold text-slate-900">Evidence Confidence:</span> {condInfo.evidence_confidence}</p>
              )}
              {Array.isArray(condInfo.evidence_limitations) && condInfo.evidence_limitations.length > 0 && (
                <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 mt-2">
                  <span className="font-semibold text-slate-800 block mb-1">Evidence Limitations:</span>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600">
                    {condInfo.evidence_limitations.map((lim, idx) => (
                      <li key={idx}>{lim}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* E. Two-Sided Dispute Assessment */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <Scale className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-slate-900 text-sm">Two-Sided Dispute Assessment</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Retailer-Side Assessment</h3>
              <p className="text-slate-700 leading-relaxed">{dispute.retailer_side || 'No retailer-side findings available.'}</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
              <h3 className="font-bold text-slate-900 uppercase tracking-wider text-[11px]">Customer-Side Assessment</h3>
              <p className="text-slate-700 leading-relaxed">{dispute.customer_side || 'No customer-side findings available.'}</p>
            </div>
          </div>
        </div>

        {/* F. Final Recommendation & Conditional Complaint Email */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <h2 className="font-bold text-slate-900 text-sm">Final Recommendation</h2>
          <p className="text-sm text-slate-800 leading-relaxed">{prepared.final_recommendation}</p>

          {!prepared.email_eligible && prepared.email_eligibility_reason && (
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{prepared.email_eligibility_reason}</span>
            </div>
          )}
        </div>

        {/* Bottom CTA */}
        <div className="flex justify-between items-center pt-2">
          <Link
            to="/verify"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
          >
            <span>Start Another Verification</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-in fade-in">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shadow-inner">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
                  Verification Components
                </h1>
                <StatusBadge status={ver.overall_result || 'COMPLETED'} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Multi-channel neural synthesis for Order #{analysis.order_id || 'Direct Video'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => navigate('/evidence', { state: { analysis } })}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors"
            >
              <Film className="w-4 h-4" />
              <span>Inspect AI Evidence ({analysis.selected_frames})</span>
            </button>
            <button
              onClick={() =>
                navigate('/emails', {
                  state: {
                    complaintFindings: {
                      order_id: analysis.order_id || undefined,
                      expected_quantity: ver.expected_quantity,
                      detected_quantity: ver.detected_quantity,
                      qr_verification_result: ver.label_verification,
                      video_verification_summary: analysis.explanation,
                      package_condition: ver.condition,
                      damage_severity_score: ver.damage_severity_score ?? 0,
                      evidence_confidence: ver.evidence_confidence ?? ver.video_evidence_quality_score ?? 0,
                      suspected_prior_opening: Boolean(ver.suspected_prior_opening),
                      discrepancies: ver.overall_result === 'MISMATCH' ? [analysis.explanation] : [],
                      warnings: analysis.warnings || [],
                      verification_session_id: analysis.verification_session_id || undefined,
                    },
                  },
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors"
            >
              <Mail className="w-4 h-4" />
              <span>Prepare Complaint Email</span>
            </button>
          </div>
        </div>

        {/* Narrative Explanation */}
        <div className="mt-5 p-4 bg-slate-50 rounded-xl border border-slate-200/80">
          <span className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1">
            Synthesis Decision Explanation:
          </span>
          <p className="text-sm text-slate-800 leading-relaxed font-medium">
            {analysis.explanation}
          </p>
        </div>

        {/* Warnings list */}
        {analysis.warnings && analysis.warnings.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {analysis.warnings.map((w, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 px-3 py-2 rounded-lg border border-amber-200"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4 Core Verification Channels Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Channel 1: Label & Barcode */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <ScanBarcode className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  1. Shipping Label & Barcode
                </h3>
                <p className="text-[11px] text-slate-500">Tracking code & label OCR consensus</p>
              </div>
            </div>
            <StatusBadge status={ver.label_verification || 'INSUFFICIENT_EVIDENCE'} />
          </div>

          <ConfidenceMeter
            value={ver.label_verification_confidence}
            label="Label Decision Score"
          />

          <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1 text-slate-700 font-mono">
            <p>
              <span className="text-slate-400">Order Record:</span>{' '}
              <span className="font-semibold text-slate-900">{analysis.order_id || 'N/A'}</span>
            </p>
            <p>
              <span className="text-slate-400">Barcode Cross-Check:</span>{' '}
              <span className="text-indigo-700 font-semibold">
                {ver.label_verification === 'MATCH' ? 'Exact Match Verified' : 'Evaluated from Video Frames'}
              </span>
            </p>
          </div>
        </div>

        {/* Channel 2: Product Identity (OpenCLIP) */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <Tag className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  2. Product Identity (OpenCLIP)
                </h3>
                <p className="text-[11px] text-slate-500">Visual reference cosine similarity</p>
              </div>
            </div>
            <StatusBadge status={ver.product_match || 'UNCERTAIN'} />
          </div>

          <ConfidenceMeter
            value={ver.product_match_confidence}
            label="CLIP Cosine Decision Score"
          />

          <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1 text-slate-700">
            <p className="flex items-center gap-1 text-slate-500 text-[11px]">
              <Info className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              <span>Cosine score measures normalized image embedding similarity (not calibrated probability).</span>
            </p>
          </div>
        </div>

        {/* Channel 3: Quantity Verification */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  3. Quantity Verification (YOLOv8)
                </h3>
                <p className="text-[11px] text-slate-500">Simultaneous object count tracking</p>
              </div>
            </div>
            <StatusBadge status={ver.quantity || 'UNCERTAIN'} />
          </div>

          <ConfidenceMeter
            value={ver.quantity_confidence}
            label="Quantity Decision Score"
          />

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-center">
              <span className="text-slate-400 block text-[10px]">Expected Quantity</span>
              <span className="text-base font-bold text-slate-800">{ver.expected_quantity || 1} unit(s)</span>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-center">
              <span className="text-slate-400 block text-[10px]">Max Visible Units</span>
              <span className="text-base font-bold text-purple-700">{ver.detected_quantity || 1} unit(s)</span>
            </div>
          </div>
        </div>

        {/* Channel 4: Condition & Physical Damage */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  4. Physical Condition & Damage
                </h3>
                <p className="text-[11px] text-slate-500">Zero-shot prompt defect evaluation</p>
              </div>
            </div>
            <StatusBadge status={ver.condition || 'NO_VISIBLE_DAMAGE'} />
          </div>

          <ConfidenceMeter
            value={ver.damage_severity_score ?? 0}
            label="Damage Severity Score"
          />

          <ConfidenceMeter
            value={ver.evidence_confidence ?? ver.condition_confidence ?? 0}
            label="Evidence Confidence"
          />

          <div className="bg-slate-50 p-3 rounded-lg text-xs space-y-1.5 text-slate-700">
            <p className="font-mono">
              <span className="text-slate-400">Package Condition:</span>{' '}
              <span className="font-semibold text-slate-900">
                {ver.suspected_prior_opening
                  ? 'Suspected Prior Opening (Unconfirmed)'
                  : ver.condition === 'DAMAGED' || ver.condition === 'LIKELY_DAMAGED'
                  ? 'Visible Damage Observed'
                  : 'No Visible Damage'}
              </span>
            </p>
            {ver.package_condition_summary && (
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {ver.package_condition_summary}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Video Evidence Quality & Model Telemetry */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">
          Video Evidence Quality & Model Telemetry
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-xs text-slate-500 block mb-1">Composite Video Quality</span>
            <span className="text-2xl font-extrabold text-blue-600 font-mono">
              {Math.round((ver.video_evidence_quality_score || 0) * 100)}%
            </span>
            <p className="text-[11px] text-slate-400 mt-1">Weighted sharpness, lighting and contrast</p>
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-xs text-slate-500 block mb-1">Scene Transitions (PySceneDetect)</span>
            <span className="text-2xl font-extrabold text-slate-800 font-mono">
              {analysis.scenes?.length || 1}
            </span>
            <p className="text-[11px] text-slate-400 mt-1">Content-based boundary cuts detected</p>
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-xs text-slate-500 block mb-1">Total Frames Decoded</span>
            <span className="text-2xl font-extrabold text-slate-800 font-mono">
              {analysis.processed_frames}
            </span>
            <p className="text-[11px] text-slate-400 mt-1">{analysis.selected_frames} key candidates selected</p>
          </div>
        </div>

        {/* Model metadata chips */}
        {analysis.model_metadata && (
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap items-center gap-4 text-xs font-mono text-slate-600">
            <span>Model: {analysis.model_metadata.clip?.model || 'ViT-B-32'}</span>
            <span>Weights: {analysis.model_metadata.clip?.checkpoint || 'laion2b_s34b_b79k'}</span>
            <span>Detector: {analysis.model_metadata.yolo?.model || 'yolov8n'}</span>
            <span>Device: {analysis.model_metadata.clip?.device || 'cpu'}</span>
          </div>
        )}
      </div>

      {/* Bottom CTA */}
      <div className="flex justify-between items-center pt-2">
        <button
          onClick={() => navigate('/evidence', { state: { analysis } })}
          className="inline-flex items-center gap-2 px-4 py-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl text-sm font-semibold transition-colors"
        >
          <Film className="w-4 h-4" />
          <span>Back to Evidence Viewer</span>
        </button>

        <Link
          to="/verify"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
        >
          <span>Start Another Verification</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
