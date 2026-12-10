import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import { ToastProvider } from './components/ToastProvider';
import Dashboard from './pages/Dashboard';
import NewVerification from './pages/NewVerification';
import EmailCenter from './pages/EmailCenter';
import EvidenceViewer from './pages/EvidenceViewer';
import VerificationResults from './pages/VerificationResults';
import ReportView from './pages/ReportView';
import History from './pages/History';

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="verify" element={<NewVerification />} />
            <Route path="emails" element={<EmailCenter />} />
            <Route path="evidence" element={<EvidenceViewer />} />
            <Route path="evidence/:videoId" element={<EvidenceViewer />} />
            <Route path="results" element={<VerificationResults />} />
            <Route path="reports/:reportId" element={<ReportView />} />
            <Route path="history" element={<History />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
