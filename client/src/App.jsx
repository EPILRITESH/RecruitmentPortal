import { Routes, Route, Navigate } from 'react-router-dom';
import { auth } from './api';
import { Toaster } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import Deck from './pages/Deck';
import Looker from './pages/Looker';
import Rescue from './pages/Rescue';
import RescueV2 from './pages/RescueV2';
import Requirements from './pages/Requirements';
import RequirementDetail from './pages/RequirementDetail';
import Candidates from './pages/Candidates';
import CandidateDetail from './pages/CandidateDetail';
import Onboarding from './pages/Onboarding';
import OnboardingDetail from './pages/OnboardingDetail';
import AIAgents from './pages/AIAgents';
import Settings from './pages/Settings';
import PortalPayments from './pages/PortalPayments';
import InterviewForms from './pages/InterviewForms';
import ProcessGuide from './pages/ProcessGuide';
import Apply from './public/Apply';
import Feedback from './public/Feedback';

function Private({ children }) {
  return auth.token ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <>
      <Toaster />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/apply/:token" element={<Apply />} />
        <Route path="/interview-form" element={<Apply />} />
        <Route path="/feedback/:token" element={<Feedback />} />
        <Route element={<Private><Layout /></Private>}>
          <Route path="/" element={<Deck />} />
          <Route path="/looker" element={<Looker />} />
          <Route path="/tasks" element={<Navigate to="/looker" replace />} />
          <Route path="/rescue" element={<Rescue />} />
          <Route path="/rescue-v2" element={<Navigate to="/rescue-recruitment" replace />} />
          <Route path="/rescue-recruitment" element={<RescueV2 key="recruitment" board="recruitment" />} />
          <Route path="/rescue-onboarding" element={<RescueV2 key="onboarding" board="onboarding" />} />
          <Route path="/jd" element={<Navigate to="/requirements?view=jd" replace />} />
          <Route path="/requirements" element={<Requirements />} />
          <Route path="/requirements/:id" element={<RequirementDetail />} />
          <Route path="/candidates" element={<Candidates />} />
          <Route path="/candidates/:id" element={<CandidateDetail />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/onboarding/:id" element={<OnboardingDetail />} />
          <Route path="/portal-payments" element={<PortalPayments key="portal" />} />
          <Route path="/placement-payments" element={<PortalPayments key="placement" kind="placement" />} />
          <Route path="/interview-forms" element={<InterviewForms />} />
          <Route path="/ai" element={<AIAgents />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/guide" element={<ProcessGuide />} />
          <Route path="/mis" element={<Navigate to="/" replace />} />
          <Route path="/fms" element={<Navigate to="/candidates" replace />} />
          <Route path="/plan-actual" element={<Navigate to="/candidates" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  );
}
