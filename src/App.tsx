/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';

import LandingPage from './pages/LandingPage';
import RegisterPage from './pages/RegisterPage';
import LoginPage from './pages/LoginPage';
import HomeFeedPage from './pages/HomeFeedPage';
import CreatePostPage from './pages/CreatePostPage';
import PostDetailPage from './pages/PostDetailPage';
import CommentSectionPage from './pages/CommentSectionPage';
import ProfilePage from './pages/ProfilePage';
import DetectionResultsPage from './pages/DetectionResultsPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import EvidenceManagementPage from './pages/EvidenceManagementPage';
import ComplaintManagementPage from './pages/ComplaintManagementPage';
import BlockchainVerificationPage from './pages/BlockchainVerificationPage';
import AnalyticsReportsPage from './pages/AnalyticsReportsPage';
import YouTubeAnalyzerPage from './pages/YouTubeAnalyzerPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/feed" element={<HomeFeedPage />} />
          <Route path="/create-post" element={<CreatePostPage />} />
          <Route path="/posts/:postId" element={<PostDetailPage />} />
          <Route path="/comments" element={<CommentSectionPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/youtube" element={<YouTubeAnalyzerPage />} />
          <Route path="/detections" element={<DetectionResultsPage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/evidence" element={<EvidenceManagementPage />} />
          <Route path="/evidence/:caseId" element={<EvidenceManagementPage />} />
          <Route path="/complaints" element={<ComplaintManagementPage />} />
          <Route path="/blockchain" element={<BlockchainVerificationPage />} />
          <Route path="/analytics" element={<AnalyticsReportsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
