import { Routes, Route, Navigate } from 'react-router-dom';
import { auth } from './api';
import { Toaster } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Looker from './pages/Looker';
import Rescue from './pages/Rescue';
import JDLibrary from './pages/JDLibrary';
import Requirements from './pages/Requirements';
import RequirementDetail from './pages/RequirementDetail';
import Candidates from './pages/Candidates';
import CandidateDetail from './pages/CandidateDetail';
import Onboarding from './pages/Onboarding';
import OnboardingDetail from './pages/OnboardingDetail';
import AIAgents from './pages/AIAgents';
import Settings from './pages/Settings';
import ProcessGuide from './pages/ProcessGuide';
import PlanActual from './pages/PlanActual';
import Apply from './public/Apply';
import Careers from './public/Careers';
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
        <Route path="/careers" element={<Careers />} />
        <Route path="/feedback/:token" element={<Feedback />} />
        <Route element={<Private><Layout /></Private>}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/looker" element={<Looker />} />
          <Route path="/tasks" element={<Navigate to="/looker" replace />} />
          <Route path="/rescue" element={<Rescue />} />
          <Route path="/jd" element={<JDLibrary />} />
          <Route path="/requirements" element={<Requirements />} />
          <Route path="/requirements/:id" element={<RequirementDetail />} />
          <Route path="/candidates" element={<Candidates />} />
          <Route path="/candidates/:id" element={<CandidateDetail />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/onboarding/:id" element={<OnboardingDetail />} />
          <Route path="/ai" element={<AIAgents />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/guide" element={<ProcessGuide />} />
          <Route path="/mis" element={<Navigate to="/" replace />} />
          <Route path="/fms" element={<PlanActual />} />
          <Route path="/plan-actual" element={<Navigate to="/fms" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  );
}
