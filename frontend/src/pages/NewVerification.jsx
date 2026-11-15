import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Package,
  Image as ImageIcon,
  FileText,
  Film,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  X,
  Play,
  ScanBarcode,
  Loader2,
  Layers,
  Sparkles,
  Info,
} from 'lucide-react';
import { verificationApi } from '../api/verificationApi';

const STEPS = [
  { id: 1, title: 'Order Details', icon: Package },
  { id: 2, title: 'Product Reference', icon: ImageIcon },
  { id: 3, title: 'Shipping Label', icon: FileText },
  { id: 4, title: 'Unboxing Video', icon: Film },
];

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

export default function NewVerification() {
  const navigate = useNavigate();
  const location = useLocation();

  const [currentStep, setCurrentStep] = useState(1);
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  // Form State
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [platform, setPlatform] = useState('flipkart');
  const [orderId, setOrderId] = useState('');
  const [trackingId, setTrackingId] = useState('');
  const [productName, setProductName] = useState('');
  const [colour, setColour] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [courier, setCourier] = useState('');
  const [pinCode, setPinCode] = useState('');

  // Media State
  const [referenceFile, setReferenceFile] = useState(null);
  const [referencePreview, setReferencePreview] = useState(null);
  const [existingReferences, setExistingReferences] = useState([]);

  const [labelFile, setLabelFile] = useState(null);
  const [labelPreview, setLabelPreview] = useState(null);
  const [labelScanning, setLabelScanning] = useState(false);
  const [labelScanResult, setLabelScanResult] = useState(null);

  const [videoFile, setVideoFile] = useState(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState(null);
  const [videoDuration, setVideoDuration] = useState(0);

  // Execution State
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStatusText, setAnalysisStatusText] = useState('');
  const [error, setError] = useState(null);

  // Load orders on mount
  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const ords = await verificationApi.getOrders();
        setOrders(ords);

        // Pre-fill if navigation came with selected order
        if (location.state?.selectedOrder) {
          applyOrder(location.state.selectedOrder);
        } else if (ords.length > 0) {
          applyOrder(ords[0]);
        }
      } catch (err) {
        console.error('Failed to load orders', err);
      } finally {
        setLoadingOrders(false);
      }
    };
    fetchOrders();
  }, [location.state]);

  const applyOrder = async (ord) => {
    if (!ord) return;
    setSelectedOrderId(ord.order_id);
    setPlatform(ord.platform || 'flipkart');
    setOrderId(ord.order_id || '');
    setTrackingId(ord.tracking_id || '');

    const firstItem = ord.items?.[0] || {};
    setProductName(firstItem.product_name || '');
    setColour(firstItem.colour || '');
    setQuantity(firstItem.expected_quantity || 1);

    // Load any existing reference images for this order
    try {
      const refs = await verificationApi.getOrderReferences(ord.order_id);
      setExistingReferences(refs);
    } catch {
      setExistingReferences([]);
    }
  };

  const handleOrderSelect = (e) => {
    const oId = e.target.value;
    if (oId === 'custom') {
      setSelectedOrderId('custom');
      setOrderId('');
      setTrackingId('');
      setProductName('');
      setColour('');
      setQuantity(1);
      setExistingReferences([]);
      return;
    }
    const found = orders.find((o) => o.order_id === oId);
    if (found) {
      applyOrder(found);
    }
  };

  // Reference file selection
  const handleReferenceChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setReferenceFile(file);
      setReferencePreview(URL.createObjectURL(file));
    }
  };

  // Label file selection
  const handleLabelChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setLabelFile(file);
      setLabelPreview(URL.createObjectURL(file));
      setLabelScanResult(null);
    }
  };

  const handleScanLabel = async () => {
    if (!labelFile) return;
    setLabelScanning(true);
    setLabelScanResult(null);
    setError(null);
    try {
      const result = await verificationApi.analyzeLabelMedia(labelFile, {
        expected_platform: platform,
        expected_order_id: orderId,
        expected_product_name: productName,
      });
      setLabelScanResult(result);
    } catch (err) {
      setError(`Label OCR failed: ${err.message}`);
    } finally {
      setLabelScanning(false);
    }
  };

  // Video file selection
  const handleVideoChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const ext = file.name.split('.').pop().toLowerCase();
      if (!['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
        setError(`Unsupported video format '.${ext}'. Please choose an MP4, MOV, or WEBM video.`);
        return;
      }
      setVideoFile(file);
      const url = URL.createObjectURL(file);
      setVideoPreviewUrl(url);
      setError(null);
    }
  };

  // Execute full video analysis
  const handleStartAnalysis = async () => {
    if (!videoFile) {
      setError('Please select an unboxing video before starting analysis.');
      return;
    }

    setAnalyzing(true);
    setError(null);
    setUploadProgress(0);
    setAnalysisStatusText('Uploading video to backend...');

    const formData = new FormData();
    formData.append('file', videoFile);

    if (referenceFile) {
      formData.append('reference_image', referenceFile);
    }
    if (orderId) {
      formData.append('order_id', orderId);
    }
    if (productName) {
      formData.append('expected_product_name', productName);
    }
    if (platform) {
      formData.append('expected_platform', platform);
    }
    if (quantity) {
      formData.append('expected_quantity', String(quantity));
    }
    if (colour) {
      formData.append('expected_colour', colour);
    }

    try {
      // Step tracker simulator during CPU inference
      const statusTimer = setTimeout(() => {
        setAnalysisStatusText('Running PySceneDetect & adaptive frame candidate extraction...');
      }, 3000);

      const statusTimer2 = setTimeout(() => {
        setAnalysisStatusText('Executing OpenCLIP ViT-B-32 zero-shot relevance & YOLOv8 detection...');
      }, 7000);

      const statusTimer3 = setTimeout(() => {
        setAnalysisStatusText('Fusing multi-channel verification and synthesizing confidence scores...');
      }, 12000);

      const response = await verificationApi.analyzeVideoEvidence(formData, (progress) => {
        setUploadProgress(progress);
        if (progress === 100) {
          setAnalysisStatusText('Video uploaded. Processing AI models on CPU...');
        }
      });

      clearTimeout(statusTimer);
      clearTimeout(statusTimer2);
      clearTimeout(statusTimer3);

      // Navigate to Evidence Viewer with the result
      navigate('/evidence', {
        state: {
          analysis: response,
          videoLocalUrl: videoPreviewUrl,
        },
      });
    } catch (err) {
      setError(err.message || 'Video analysis failed. Please try again.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Steps Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <div className="flex items-center justify-between">
          {STEPS.map((s, idx) => {
            const Icon = s.icon;
            const isCompleted = currentStep > s.id;
            const isCurrent = currentStep === s.id;

            return (
              <React.Fragment key={s.id}>
                <button
                  onClick={() => setCurrentStep(s.id)}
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
          <button onClick={() => setError(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STEP 1: Order Details */}
      {currentStep === 1 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 animate-in fade-in">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Step 1: Select or Enter Order Details</h3>
            <p className="text-xs text-slate-500">
              Link this verification to an existing retail order or provide custom product specifications.
            </p>
          </div>

          {/* Quick preset selector */}
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Select Preset Demonstration Order:
            </label>
            <select
              value={selectedOrderId}
              onChange={handleOrderSelect}
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none"
            >
              <option value="custom">-- Custom Order Input (Manual) --</option>
              {orders.map((o) => (
                <option key={o.order_id} value={o.order_id}>
                  [{o.platform.toUpperCase()}] {o.order_id} - {o.items?.[0]?.product_name} (Qty: {o.items?.[0]?.expected_quantity})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Platform / Store <span className="text-rose-500">*</span>
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="amazon">Amazon</option>
                <option value="flipkart">Flipkart</option>
                <option value="blinkit">Blinkit</option>
                <option value="other">Other Retailer</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Order ID <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="e.g. DEMO-OD-FLIPKART-88214"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                AWB / Tracking Number
              </label>
              <input
                type="text"
                value={trackingId}
                onChange={(e) => setTrackingId(e.target.value)}
                placeholder="e.g. FMPC000188214"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Expected Quantity <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                max="20"
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Expected Product Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Rocsil Analog Watch For Women or Realme Buds T200x"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Colour / Model / Variant
              </label>
              <input
                type="text"
                value={colour}
                onChange={(e) => setColour(e.target.value)}
                placeholder="e.g. Black / Gold / Silver"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Delivery PIN Code
              </label>
              <input
                type="text"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                placeholder="e.g. 411037"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-none font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-slate-100">
            <button
              onClick={() => setCurrentStep(2)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
            >
              <span>Next: Product Reference</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Product Reference */}
      {currentStep === 2 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 animate-in fade-in">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Step 2: Expected Product Reference Image</h3>
            <p className="text-xs text-slate-500">
              Provide an official reference image of the ordered product for OpenCLIP visual cosine comparison.
            </p>
          </div>

          {/* Stored order references notice */}
          {existingReferences.length > 0 && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-900 mb-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>Found {existingReferences.length} Stored Reference Image(s) for Order {orderId}:</span>
              </div>
              <div className="flex gap-3 overflow-x-auto py-1">
                {existingReferences.map((ref) => (
                  <div key={ref.id} className="relative group rounded-lg overflow-hidden border border-blue-200 bg-white">
                    <img
                      src={verificationApi.getMediaUrl(`references/${ref.relative_path}`)}
                      alt="Reference"
                      className="w-24 h-24 object-cover"
                    />
                    <div className="absolute bottom-0 inset-x-0 bg-blue-900/80 text-white text-[10px] p-1 text-center font-mono truncate">
                      {ref.original_filename}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upload new reference image */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Upload Reference Product Image (JPEG / PNG):
            </label>
            <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-6 text-center transition-colors bg-slate-50/50">
              {referencePreview ? (
                <div className="flex flex-col items-center">
                  <img
                    src={referencePreview}
                    alt="Uploaded Reference"
                    className="max-h-48 rounded-lg shadow-sm border border-slate-200 mb-3"
                  />
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-medium text-slate-700">{referenceFile?.name}</span>
                    <button
                      onClick={() => {
                        setReferenceFile(null);
                        setReferencePreview(null);
                      }}
                      className="text-xs text-rose-600 hover:text-rose-800 font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <label className="cursor-pointer flex flex-col items-center">
                  <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                    <ImageIcon className="w-6 h-6" />
                  </div>
                  <span className="text-sm font-semibold text-slate-800">
                    Click to browse or drop reference photo
                  </span>
                  <span className="text-xs text-slate-400 mt-1">PNG, JPG, WEBP up to 10 MB</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleReferenceChange}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <button
              onClick={() => setCurrentStep(1)}
              className="inline-flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-900 rounded-lg text-sm font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              onClick={() => setCurrentStep(3)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
            >
              <span>Next: Shipping Label</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Shipping Label */}
      {currentStep === 3 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 animate-in fade-in">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Step 3: Shipping Label (OCR & Barcode)</h3>
            <p className="text-xs text-slate-500">
              Upload a clear photo of the shipping label on the package for OCR text parsing and barcode verification.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Shipping Label Photo:
              </label>
              <div className="border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-6 text-center transition-colors bg-slate-50/50">
                {labelPreview ? (
                  <div className="flex flex-col items-center">
                    <img
                      src={labelPreview}
                      alt="Uploaded Label"
                      className="max-h-56 rounded-lg shadow-sm border border-slate-200 mb-3"
                    />
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-medium text-slate-700">{labelFile?.name}</span>
                      <button
                        onClick={() => {
                          setLabelFile(null);
                          setLabelPreview(null);
                          setLabelScanResult(null);
                        }}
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
                      Upload shipping label photo
                    </span>
                    <span className="text-xs text-slate-400 mt-1">High resolution recommended</span>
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
                  onClick={handleScanLabel}
                  disabled={labelScanning}
                  className="w-full mt-3 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  {labelScanning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Extracting OCR & Barcode...</span>
                    </>
                  ) : (
                    <>
                      <ScanBarcode className="w-4 h-4" />
                      <span>Test Scan Label Now</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Label Scan Findings */}
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 flex flex-col justify-between">
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Label Scan Findings
                </h4>

                {labelScanResult ? (
                  <div className="space-y-3 text-xs">
                    <div className="p-3 bg-white rounded-lg border border-slate-200">
                      <p className="font-semibold text-slate-900 mb-1">
                        Order Verification Status:{' '}
                        <span className={`font-mono ${
                          labelScanResult.codes?.length > 0 &&
                          labelScanResult.order_verification?.verification_status === 'verified'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}>
                          {labelScanResult.order_verification?.verification_status || 'N/A'}
                        </span>
                      </p>
                      <p className="text-slate-600">
                        Barcode/QR decoding: {labelScanResult.codes?.length > 0
                          ? 'Decoded'
                          : 'Unreadable — no barcode/QR code decoded'}
                      </p>
                      <p className="text-slate-600">
                        Codes found: {labelScanResult.codes?.length || 0}
                      </p>
                      {labelScanResult.codes?.[0] && (
                        <p className="font-mono text-[11px] text-blue-600 mt-1">
                          Decoded: {labelScanResult.codes[0].text} ({labelScanResult.codes[0].type})
                        </p>
                      )}
                    </div>

                    <div className="p-3 bg-white rounded-lg border border-slate-200">
                      <p className="font-semibold text-slate-900 mb-1">
                        Label Analysis Status:{' '}
                        <span className="text-blue-700 font-mono">
                          {labelScanResult.label_analysis?.status || 'N/A'}
                        </span>
                      </p>
                      <div className="space-y-0.5 text-slate-600 text-[11px]">
                        {LABEL_SUMMARY_FIELDS.map(([label, field]) => {
                          const value = labelScanResult.label_analysis?.summary?.[field];
                          return (
                            <p key={field}>{label}: {value == null || value === '' ? 'N/A' : value}</p>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="h-44 flex flex-col items-center justify-center text-center text-slate-400">
                    <FileText className="w-8 h-8 mb-2 stroke-1" />
                    <p className="text-xs">
                      Upload label image and click "Test Scan Label" to preview extracted OCR fields.
                    </p>
                  </div>
                )}
              </div>

              <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-4">
                <Info className="w-3.5 h-3.5 shrink-0" />
                <span>Shipping labels captured in the unboxing video will also be analyzed automatically.</span>
              </div>
            </div>
          </div>

          <div className="flex justify-between pt-4 border-t border-slate-100">
            <button
              onClick={() => setCurrentStep(2)}
              className="inline-flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-900 rounded-lg text-sm font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              onClick={() => setCurrentStep(4)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-semibold shadow-sm transition-all"
            >
              <span>Next: Unboxing Video</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Unboxing Video & AI Verification */}
      {currentStep === 4 && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-6 animate-in fade-in">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Step 4: Unboxing Video & Intelligent Evidence Analysis</h3>
            <p className="text-xs text-slate-500">
              Upload the complete customer unboxing recording. The AI pipeline will extract key evidence frames across scene cuts and motion deltas.
            </p>
          </div>

          {/* Video Dropzone */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Unboxing Recording File (MP4, MOV, WEBM):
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
                      onClick={() => {
                        setVideoFile(null);
                        setVideoPreviewUrl(null);
                        setVideoDuration(0);
                      }}
                      className="text-xs text-rose-600 hover:text-rose-800 font-semibold"
                    >
                      Change Video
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
              Ready to verify with the following configuration:
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Order ID</span>
                <span className="font-semibold text-slate-800 truncate block">{orderId || 'Custom'}</span>
              </div>
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Platform</span>
                <span className="font-semibold text-slate-800 capitalize block">{platform}</span>
              </div>
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Product</span>
                <span className="font-semibold text-slate-800 truncate block">{productName || 'Unspecified'}</span>
              </div>
              <div className="p-2 bg-white rounded border border-slate-200">
                <span className="text-slate-400 block text-[10px]">Expected Units</span>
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
                * Note: Model inference runs locally on CPU using OpenCLIP ViT-B-32 and YOLOv8. Processing typically takes 5–25 seconds depending on duration.
              </p>
            </div>
          )}

          {/* Bottom Actions */}
          <div className="flex justify-between items-center pt-4 border-t border-slate-100">
            <button
              onClick={() => setCurrentStep(3)}
              disabled={analyzing}
              className="inline-flex items-center gap-2 px-4 py-2 text-slate-600 hover:text-slate-900 rounded-lg text-sm font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>

            <button
              onClick={handleStartAnalysis}
              disabled={!videoFile || analyzing}
              className="inline-flex items-center gap-2.5 px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl text-sm font-bold shadow-md transition-all transform active:scale-95 cursor-pointer disabled:cursor-not-allowed"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing Video Evidence...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Start Intelligent AI Verification</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
