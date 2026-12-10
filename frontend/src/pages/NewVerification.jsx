import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package,
  FileText,
  Film,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  X,
  ScanBarcode,
  Loader2,
  Sparkles,
  Info,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';

const STEPS = [
  { id: 1, title: 'Order Details', icon: Package },
  { id: 2, title: 'Shipping Label / QR', icon: FileText },
  { id: 3, title: 'Unboxing Video', icon: Film },
];

const PLATFORM_OPTIONS = ['Amazon', 'Flipkart', 'Blinkit', 'Other'];

const LABEL_SUMMARY_FIELDS = [
  ['Platform', 'platform'],
  ['Courier', 'courier'],
  ['Order ID', 'order_id'],
  ['AWB/Tracking', 'tracking_number'],
  ['PIN Code', 'pin_code'],
  ['Product', 'product'],
  ['Colour/Model', 'colour_model'],
  ['Quantity', 'quantity'],
];

const FALLBACK_PRODUCTS = [
  {
    product: 'realme Buds T200x',
    platform: 'Flipkart',
    courier: 'Ekart Logistics',
    order_id: 'OD-REALME-T200X-1001',
    awb_tracking_number: 'FMPC-REALME-2001',
    pin_code: null,
    model_colour: null,
    model: null,
    colour: null,
    quantity: 1,
  },
  {
    product: 'boAt Rockerz 430',
    platform: 'Amazon',
    courier: 'Amazon Transportation Services',
    order_id: 'OD-BOAT-R430-4021',
    awb_tracking_number: 'AMZN-BOAT-7741',
    pin_code: null,
    model_colour: null,
    model: null,
    colour: null,
    quantity: 1,
  },
  {
    product: 'VGR V-055 Trimmer',
    platform: 'Flipkart',
    courier: 'Ekart Logistics',
    order_id: 'OD290920260550001234',
    awb_tracking_number: 'VGR055-DEMO-2026-01',
    pin_code: '411037',
    model_colour: 'V-055 / Black/Blue',
    model: 'V-055',
    colour: 'Black/Blue',
    quantity: 1,
  },
];

export default function NewVerification() {
  const navigate = useNavigate();

  const [currentStep, setCurrentStep] = useState(1);
  const [productPresets, setProductPresets] = useState(FALLBACK_PRODUCTS);
  const [loadingPresets, setLoadingPresets] = useState(true);

  // Stage 1: Editable Customer Order Details State
  const [selectedProductPreset, setSelectedProductPreset] = useState(FALLBACK_PRODUCTS[0].product);
  const [platform, setPlatform] = useState(FALLBACK_PRODUCTS[0].platform);
  const [expectedProductName, setExpectedProductName] = useState(FALLBACK_PRODUCTS[0].product);
  const [expectedColour, setExpectedColour] = useState('');
  const [expectedModel, setExpectedModel] = useState('');
  const [quantity, setQuantity] = useState(1);

  // Stage 2: Shipping Label / QR State
  const [labelFile, setLabelFile] = useState(null);
  const [labelPreview, setLabelPreview] = useState(null);
  const [labelScanning, setLabelScanning] = useState(false);
  const [labelScanResult, setLabelScanResult] = useState(null);
  const [labelError, setLabelError] = useState(null);

  // Stage 3: Unboxing Video State
  const [videoFile, setVideoFile] = useState(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState(null);
  const [videoDuration, setVideoDuration] = useState(0);

  // Execution & Duplicate-Submission Guards
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStatusText, setAnalysisStatusText] = useState('');
  const [error, setError] = useState(null);
  const qrSubmittingRef = useRef(false);
  const videoSubmittingRef = useRef(false);

  const invalidateQrVerification = () => {
    setLabelScanResult(null);
    setLabelError(null);
    setError(null);
  };

  const applyProductPreset = (preset) => {
    if (!preset) return;
    setSelectedProductPreset(preset.product || '');
    setPlatform(preset.platform || 'Flipkart');
    setExpectedProductName(preset.product || '');
    setExpectedColour(preset.colour || '');
    setExpectedModel(preset.model || '');
    setQuantity(preset.quantity || 1);
  };

  useEffect(() => {
    let mounted = true;
    const fetchPresets = async () => {
      try {
        const products = await verificationApi.getDemoProducts();
        if (mounted && Array.isArray(products) && products.length > 0) {
          setProductPresets(products);
          applyProductPreset(products[0]);
        }
      } catch {
        // Use fallback presets if backend is unavailable on initial load
      } finally {
        if (mounted) setLoadingPresets(false);
      }
    };
    fetchPresets();
    return () => {
      mounted = false;
    };
  }, []);

  const handleProductSelect = (e) => {
    const prodName = e.target.value;
    const found = productPresets.find((p) => p.product === prodName);
    if (found) {
      applyProductPreset(found);
      invalidateQrVerification();
    }
  };

  // Label file selection / replacement
  const handleLabelChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setLabelFile(file);
      setLabelPreview(URL.createObjectURL(file));
      invalidateQrVerification();
    }
  };

  const handleRemoveLabel = () => {
    setLabelFile(null);
    setLabelPreview(null);
    invalidateQrVerification();
  };

  const handleScanLabel = async () => {
    if (!labelFile || qrSubmittingRef.current) return null;
    if (!expectedProductName.trim()) {
      setError('Please enter the expected product name in Step 1 before verifying the shipping label.');
      return null;
    }

    qrSubmittingRef.current = true;
    setLabelScanning(true);
    setLabelScanResult(null);
    setLabelError(null);
    setError(null);

    try {
      const result = await verificationApi.analyzeLabelMedia(labelFile, {
        expected_platform: platform,
        expected_product_name: expectedProductName.trim(),
        expected_colour: expectedColour.trim() || undefined,
        expected_model: expectedModel.trim() || undefined,
        expected_quantity: quantity,
        prepared_mode: true,
      });
      setLabelScanResult(result);
      if (result?.prepared_qr_report?.comparison_status === 'MISMATCH') {
        const msg =
          result.prepared_qr_report.discrepancy_message ||
          'Order detail discrepancy detected. Please review the highlighted fields before continuing.';
        setLabelError(msg);
      }
      return result;
    } catch (err) {
      const msg = err.message || 'The uploaded file could not be validated. Please check the file and try again.';
      setLabelError(msg);
      setError(msg);
      return null;
    } finally {
      setLabelScanning(false);
      qrSubmittingRef.current = false;
    }
  };

  const qrComparisonPassed = Boolean(
    labelScanResult &&
      labelScanResult.prepared_qr_report?.comparison_status === 'MATCH' &&
      labelScanResult.prepared_qr_report?.can_proceed === true &&
      !labelError
  );

  const mismatchedFields = labelScanResult?.prepared_qr_report?.mismatched_fields || [];
  const mismatchedFieldKeys = new Set(mismatchedFields.map((m) => m.field));

  const handleProceedToVideo = async () => {
    if (!labelFile) {
      setError('Please upload a shipping-label/QR image before proceeding.');
      return;
    }
    let scanData = labelScanResult;
    if (!scanData) {
      scanData = await handleScanLabel();
      if (!scanData) return;
    }
    if (
      scanData?.prepared_qr_report?.comparison_status !== 'MATCH' ||
      scanData?.prepared_qr_report?.can_proceed !== true
    ) {
      setError(
        scanData?.prepared_qr_report?.discrepancy_message ||
          'Order detail discrepancy detected. Please review the highlighted fields before continuing.'
      );
      return;
    }
    setError(null);
    setCurrentStep(3);
  };

  // Video file selection / replacement
  const handleVideoChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const ext = file.name.split('.').pop().toLowerCase();
      if (!['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
        setError(`Unsupported video format '.${ext}'. Please choose an MP4, MOV, MKV, AVI, or WEBM video.`);
        return;
      }
      setVideoFile(file);
      const url = URL.createObjectURL(file);
      setVideoPreviewUrl(url);
      setError(null);
    }
  };

  const handleRemoveVideo = () => {
    setVideoFile(null);
    setVideoPreviewUrl(null);
    setVideoDuration(0);
    setError(null);
  };

  // Execute full video analysis (guarded against duplicate clicks/re-renders)
  const handleStartAnalysis = async () => {
    if (!videoFile || videoSubmittingRef.current || analyzing) {
      if (!videoFile) setError('Please select an unboxing video before starting analysis.');
      return;
    }
    if (!qrComparisonPassed) {
      setError('Please complete shipping-label verification without discrepancies before analyzing the video.');
      return;
    }

    videoSubmittingRef.current = true;
    setAnalyzing(true);
    setError(null);
    setUploadProgress(0);
    setAnalysisStatusText('Uploading video for verification...');

    const qrReport = labelScanResult?.prepared_qr_report || {};
    const formData = new FormData();
    formData.append('file', videoFile);
    formData.append('prepared_mode', 'true');

    if (qrReport.order_id) {
      formData.append('order_id', qrReport.order_id);
    }
    if (expectedProductName.trim()) {
      formData.append('expected_product_name', expectedProductName.trim());
    }
    if (platform) {
      formData.append('expected_platform', platform);
    }
    if (quantity) {
      formData.append('expected_quantity', String(quantity));
    }
    if (expectedColour.trim()) {
      formData.append('expected_colour', expectedColour.trim());
    }
    if (labelFile?.name) {
      formData.append('qr_filename', labelFile.name);
    }
    if (qrReport.associated_product) {
      formData.append('qr_associated_product', qrReport.associated_product);
    }

    let statusTimer;
    let statusTimer2;
    let statusTimer3;

    try {
      statusTimer = setTimeout(() => {
        setAnalysisStatusText('Extracting key frames and evaluating package presentation...');
      }, 3000);

      statusTimer2 = setTimeout(() => {
        setAnalysisStatusText('Analyzing unboxing continuity and product consistency...');
      }, 7000);

      statusTimer3 = setTimeout(() => {
        setAnalysisStatusText('Finalizing verification findings...');
      }, 12000);

      const response = await verificationApi.analyzeVideoEvidence(formData, (progress) => {
        setUploadProgress(progress);
        if (progress === 100) {
          setAnalysisStatusText('Video uploaded. Processing verification checks...');
        }
      });

      navigate('/results', {
        state: {
          analysis: response,
          qrAnalysis: labelScanResult,
          customerOrderDetails: {
            platform,
            product: expectedProductName.trim(),
            colour: expectedColour.trim() || null,
            model: expectedModel.trim() || null,
            quantity,
          },
          videoLocalUrl: videoPreviewUrl,
        },
      });
    } catch (err) {
      setError(
        err.message || 'The supplied evidence could not be validated against the current order. Please review the submitted information.'
      );
    } finally {
      clearTimeout(statusTimer);
      clearTimeout(statusTimer2);
      clearTimeout(statusTimer3);
      setAnalyzing(false);
      videoSubmittingRef.current = false;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Steps Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="flex items-center justify-between">
          {STEPS.map((s, idx) => {
            const isCompleted = currentStep > s.id;
            const isCurrent = currentStep === s.id;

            return (
              <React.Fragment key={s.id}>
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => {
                    if (s.id === 1 || s.id === 2 || (s.id === 3 && qrComparisonPassed)) {
                      setCurrentStep(s.id);
                    }
                  }}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                    isCurrent
                      ? 'bg-blue-600 text-white shadow-sm'
                      : isCompleted
                      ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                      : 'text-slate-500 hover:bg-slate-100'
                  }`}
                >
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${
                      isCurrent
                        ? 'bg-blue-700 text-white'
                        : isCompleted
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {isCompleted ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.id}
                  </div>
                  <span className="hidden sm:inline">{s.title}</span>
                </button>
                {idx < STEPS.length - 1 && (
                  <div className="flex-1 h-0.5 bg-slate-200 mx-2 hidden sm:block" />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Error alert */}
      {error && (
        <div role="alert" className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-sm flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Verification Notice</p>
              <p>{error}</p>
            </div>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STAGE 1: Order Details */}
      {currentStep === 1 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 animate-in fade-in">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Step 1: Order Details</h3>
            <p className="text-xs text-slate-500">
              Select a product to pre-fill order details, or edit the fields below to match your purchase.
            </p>
          </div>

          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80">
            <label htmlFor="product-select" className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Product Selection <span className="text-rose-500">*</span>
            </label>
            <select
              id="product-select"
              value={selectedProductPreset}
              onChange={handleProductSelect}
              disabled={loadingPresets}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-sm text-slate-800 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              {productPresets.map((p) => (
                <option key={p.product} value={p.product}>
                  {p.product}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="platform-select" className="block text-xs font-semibold text-slate-700 mb-1">
                Shopping Platform <span className="text-rose-500">*</span>
              </label>
              <select
                id="platform-select"
                value={platform}
                onChange={(e) => {
                  setPlatform(e.target.value);
                  invalidateQrVerification();
                }}
                className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-slate-800 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none ${
                  mismatchedFieldKeys.has('platform') ? 'border-rose-500 ring-1 ring-rose-300' : 'border-slate-300'
                }`}
              >
                {PLATFORM_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="quantity-input" className="block text-xs font-semibold text-slate-700 mb-1">
                Quantity Ordered <span className="text-rose-500">*</span>
              </label>
              <input
                id="quantity-input"
                type="number"
                min="1"
                max="50"
                value={quantity}
                onChange={(e) => {
                  setQuantity(Math.max(1, parseInt(e.target.value, 10) || 1));
                  invalidateQrVerification();
                }}
                className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-slate-800 font-mono focus:ring-2 focus:ring-blue-500 focus:outline-none ${
                  mismatchedFieldKeys.has('quantity') ? 'border-rose-500 ring-1 ring-rose-300' : 'border-slate-300'
                }`}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="expected-product-input" className="block text-xs font-semibold text-slate-700 mb-1">
                Expected Product Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="expected-product-input"
                type="text"
                value={expectedProductName}
                onChange={(e) => {
                  setExpectedProductName(e.target.value);
                  invalidateQrVerification();
                }}
                placeholder="Enter expected product name"
                className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-slate-800 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none ${
                  mismatchedFieldKeys.has('product') ? 'border-rose-500 ring-1 ring-rose-300' : 'border-slate-300'
                }`}
              />
            </div>

            <div>
              <label htmlFor="expected-colour-input" className="block text-xs font-semibold text-slate-700 mb-1">
                Expected Colour <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="expected-colour-input"
                type="text"
                value={expectedColour}
                onChange={(e) => {
                  setExpectedColour(e.target.value);
                  invalidateQrVerification();
                }}
                placeholder="e.g. Black"
                className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none ${
                  mismatchedFieldKeys.has('colour') ? 'border-rose-500 ring-1 ring-rose-300' : 'border-slate-300'
                }`}
              />
            </div>

            <div>
              <label htmlFor="expected-model-input" className="block text-xs font-semibold text-slate-700 mb-1">
                Expected Model <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="expected-model-input"
                type="text"
                value={expectedModel}
                onChange={(e) => {
                  setExpectedModel(e.target.value);
                  invalidateQrVerification();
                }}
                placeholder="e.g. V-055"
                className={`w-full bg-white border rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none ${
                  mismatchedFieldKeys.has('model') ? 'border-rose-500 ring-1 ring-rose-300' : 'border-slate-300'
                }`}
              />
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-500 shrink-0" />
            <span>Courier, Order ID, AWB/tracking number, and PIN code are extracted automatically from the shipping label in Step 2.</span>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                if (!expectedProductName.trim()) {
                  setError('Please enter the expected product name before continuing.');
                  return;
                }
                setError(null);
                setCurrentStep(2);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
            >
              <span>Next: Shipping Label / QR</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STAGE 2: Shipping Label / QR Upload */}
      {currentStep === 2 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 animate-in fade-in">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Step 2: Shipping Label / QR Upload</h3>
            <p className="text-xs text-slate-500">
              Upload the shipping label or QR image for <span className="font-semibold text-slate-700">{expectedProductName}</span>.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Shipping Label / QR Image:
              </label>
              <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-6 text-center transition-colors bg-slate-50/50">
                {labelPreview ? (
                  <div className="flex flex-col items-center">
                    <img
                      src={labelPreview}
                      alt="Uploaded Label"
                      className="max-h-56 rounded-lg shadow-sm border border-slate-200 mb-3"
                    />
                    <div className="flex items-center gap-3 flex-wrap justify-center">
                      <span className="text-xs font-medium text-slate-700">
                        {labelFile?.name} ({labelFile ? `${(labelFile.size / 1024).toFixed(1)} KB` : ''})
                      </span>
                      <label className="text-xs text-blue-600 hover:text-blue-800 font-semibold cursor-pointer">
                        Replace
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLabelChange}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={handleRemoveLabel}
                        className="text-xs text-rose-600 hover:text-rose-800 font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="cursor-pointer flex flex-col items-center">
                    <div className="w-12 h-12 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2">
                      <ScanBarcode className="w-6 h-6" />
                    </div>
                    <span className="text-sm font-semibold text-slate-800">
                      Upload shipping label / QR photo
                    </span>
                    <span className="text-xs text-slate-400 mt-1">PNG, JPG, WEBP supported</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLabelChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {labelFile && (
                <button
                  type="button"
                  onClick={handleScanLabel}
                  disabled={labelScanning}
                  className="w-full mt-3 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  {labelScanning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Processing QR & Shipping Label...</span>
                    </>
                  ) : (
                    <>
                      <ScanBarcode className="w-4 h-4" />
                      <span>Verify Shipping Label / QR</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Label Scan Findings & Comparison */}
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  QR & Label Verification Findings
                </h4>

                {labelScanResult ? (
                  <div className="space-y-3 text-xs">
                    {labelScanResult.prepared_qr_report?.comparison_status === 'MISMATCH' ? (
                      <div className="p-3 bg-rose-50 rounded-lg border border-rose-200 space-y-2">
                        <p className="font-bold text-rose-900">
                          Order Detail Discrepancy Detected
                        </p>
                        <p className="text-rose-800">
                          {labelScanResult.prepared_qr_report.discrepancy_message}
                        </p>
                        <div className="space-y-1 pt-1">
                          {mismatchedFields.map((m) => (
                            <div key={m.field} className="p-2 bg-white rounded border border-rose-200 text-[11px]">
                              <span className="font-semibold text-rose-900">{m.label}:</span>{' '}
                              <span className="text-slate-700">Entered "{m.entered_value}"</span>{' '}
                              <span className="text-rose-700 font-semibold">• Extracted "{m.extracted_value}"</span>
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(1)}
                          className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-semibold"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Edit Order Details</span>
                        </button>
                      </div>
                    ) : (
                      <div className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 text-emerald-900 text-xs font-medium">
                        Shipping label verified and consistent with your entered order details.
                      </div>
                    )}

                    <div className="p-3 bg-white rounded-lg border border-slate-200">
                      <p className="font-semibold text-slate-900 mb-1.5">Extracted Shipping-Label Details</p>
                      <div className="space-y-0.5 text-slate-600 text-[11px]">
                        {LABEL_SUMMARY_FIELDS.map(([label, field]) => {
                          const value = labelScanResult.label_analysis?.summary?.[field];
                          return (
                            <p key={field}>
                              <span className="font-medium text-slate-700">{label}:</span>{' '}
                              {value == null || value === '' ? 'Not provided' : value}
                            </p>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="h-44 flex flex-col items-center justify-center text-center text-slate-400">
                    <FileText className="w-8 h-8 mb-2 stroke-1" />
                    <p className="text-xs">
                      Upload a shipping label / QR image and verify it to compare against your order details.
                    </p>
                  </div>
                )}
              </div>

              <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-4">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Order details must match the shipping label before proceeding to video verification.</span>
              </div>
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCurrentStep(1)}
              className="inline-flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-900 rounded-lg text-sm font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={handleProceedToVideo}
              disabled={!labelFile || labelScanning || (labelScanResult && !qrComparisonPassed)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
            >
              <span>Next: Unboxing Video</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STAGE 3: Unboxing Video Upload */}
      {currentStep === 3 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 animate-in fade-in">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Step 3: Unboxing Video Upload</h3>
            <p className="text-xs text-slate-500">
              Upload the unboxing recording for <span className="font-semibold text-slate-700">{expectedProductName}</span>.
            </p>
          </div>

          {/* Video Dropzone */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Unboxing Recording File (MP4, MOV, MKV, AVI, WEBM):
            </label>
            <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-6 text-center transition-colors bg-slate-50/50">
              {videoPreviewUrl ? (
                <div className="flex flex-col items-center">
                  <div className="max-w-md w-full aspect-video bg-black rounded-lg overflow-hidden mb-3 shadow-md">
                    <video
                      src={videoPreviewUrl}
                      controls
                      playsInline
                      className="w-full h-full object-contain"
                      onLoadedMetadata={(e) => setVideoDuration(e.target.duration)}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-slate-800">
                      {videoFile?.name} ({(videoFile?.size / (1024 * 1024)).toFixed(1)} MB)
                      {videoDuration > 0 && ` - ${Math.round(videoDuration)}s`}
                    </span>
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={handleRemoveVideo}
                      className="text-xs text-rose-600 hover:text-rose-800 font-semibold disabled:opacity-50"
                    >
                      Replace Video
                    </button>
                  </div>
                </div>
              ) : (
                <label className="cursor-pointer flex flex-col items-center">
                  <div className="w-14 h-14 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                    <UploadCloud className="w-7 h-7" />
                  </div>
                  <span className="text-sm font-semibold text-slate-800">
                    Click to select or drop unboxing video here
                  </span>
                  <span className="text-xs text-slate-400 mt-1">MP4, MOV, MKV, WEBM up to 200 MB</span>
                  <input
                    type="file"
                    accept="video/*"
                    onChange={handleVideoChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Verification Summary Card */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Order Configuration
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Order ID</span>
                <span className="font-semibold text-slate-800 truncate block">
                  {labelScanResult?.prepared_qr_report?.order_id || 'Extracted'}
                </span>
              </div>
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Platform</span>
                <span className="font-semibold text-slate-800 block">{platform}</span>
              </div>
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Product</span>
                <span className="font-semibold text-slate-800 truncate block">{expectedProductName}</span>
              </div>
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Quantity</span>
                <span className="font-semibold text-slate-800 block">{quantity} unit(s)</span>
              </div>
            </div>
          </div>

          {/* Progress / Inference Status display */}
          {analyzing && (
            <div className="p-5 bg-blue-50 border border-blue-200 rounded-xl space-y-3 animate-in fade-in">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-blue-900 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>{analysisStatusText}</span>
                </span>
                <span className="font-mono text-blue-700 font-bold">{uploadProgress}%</span>
              </div>

              <div className="w-full bg-blue-200 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-blue-600 h-full rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>

              <p className="text-[11px] text-blue-700">
                Processing video frames and verification checks...
              </p>
            </div>
          )}

          {/* Bottom Actions */}
          <div className="flex justify-between items-center pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCurrentStep(2)}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-900 rounded-lg text-sm font-medium disabled:opacity-50"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={handleStartAnalysis}
              disabled={!videoFile || analyzing}
              className="inline-flex items-center gap-2.5 px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-bold shadow-md transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Video...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Start Verification Analysis</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
