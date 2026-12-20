import { createBrowserRouter, Outlet, ScrollRestoration } from "react-router"
import { About, Contact, Employers, Home, Jobs, NotFound, Privacy, SiteLayout } from "@/pages/site"
import { JobDetail } from "@/pages/job"
import {
  AdminSignIn,
  AuthCallback,
  ForgotPassword,
  NewPassword,
  EmployerRegister, RecruiterSignIn,
  RecruiterGoogleCallback,
  Register,
  SignIn,
} from "@/pages/auth"
import { Portal, RequireRole } from "@/pages/portal"
import { StudentApplications, StudentHome, studentNav } from "@/pages/student"
import { StudentProfile } from "@/pages/student-profile"
import { JobMarket } from "@/pages/job-market"
import { SkillProfile } from "@/pages/skill-profile"
import { StudyMaterials } from "@/pages/study-materials"
import { PracticeTests } from "@/pages/practice-tests"
import { AdminRoles } from "@/pages/admin-roles"
import { Assessments, ExamAttempt } from "@/pages/assessments"
import { AdminAssessments } from "@/pages/admin-assessments"
import { StudentSkillDetail, StudentSkills } from "@/pages/student-skills"
import { NewProject, ProjectDetail, StudentProjects } from "@/pages/student-projects"
import { RecruiterCompany, RecruiterHome, recruiterNav, RequirePasswordSet } from "@/pages/recruiter"
import { RecruiterJobEditor, RecruiterJobs } from "@/pages/recruiter-jobs"
import { AdminAudit, AdminCompanies, AdminHome, adminNav, AdminRecruiters, AdminSupport } from "@/pages/admin"
import { StudentVerified } from "@/pages/student-verified"
import { StudentPortfolio } from "@/pages/student-portfolio"
import { StudentLearnNext, StudentSkillGap } from "@/pages/student-grow"
import { StudentReports } from "@/pages/student-reports"
import { StudentPractical } from "@/pages/student-practical"
import { RecruiterCandidate, RecruiterCandidates, RecruiterCompare } from "@/pages/recruiter-candidates"
import { AdminPractical } from "@/pages/admin-practical"
import { AdminReviews } from "@/pages/admin-reviews"

function Root() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  )
}

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        element: <SiteLayout />,
        children: [
          { path: "/", element: <Home /> },
          { path: "/jobs", element: <Jobs /> },
          { path: "/jobs/:id", element: <JobDetail /> },
          { path: "/about", element: <About /> },
          { path: "/employers", element: <Employers /> },
          { path: "/privacy", element: <Privacy /> },
          { path: "/contact", element: <Contact /> },
          { path: "*", element: <NotFound /> },
        ],
      },
      { path: "/sign-in", element: <SignIn /> },
      { path: "/register", element: <Register /> },
      { path: "/forgot-password", element: <ForgotPassword /> },
      { path: "/reset-password", element: <NewPassword /> },
      { path: "/auth/callback", element: <AuthCallback /> },
      { path: "/recruiter/google/callback", element: <RecruiterGoogleCallback /> },
      { path: "/recruiter/sign-in", element: <RecruiterSignIn /> },
      { path: "/recruiter/register", element: <EmployerRegister /> },
      {
        path: "/recruiter/set-password",
        element: (
          <RequireRole role="recruiter">
            <NewPassword firstTime />
          </RequireRole>
        ),
      },
      { path: "/admin/sign-in", element: <AdminSignIn /> },
      {
        path: "/student",
        element: (
          <RequireRole role="student">
            <Portal role="student" nav={studentNav} />
          </RequireRole>
        ),
        children: [
          { index: true, element: <StudentHome /> },
          { path: "profile", element: <StudentProfile /> },
          { path: "skill-profile", element: <SkillProfile /> },
          { path: "materials", element: <StudyMaterials /> },
          { path: "practice", element: <PracticeTests /> },
          { path: "assessments", element: <Assessments /> },
          { path: "assessments/:attemptId", element: <ExamAttempt /> },
          { path: "skills", element: <StudentSkills /> },
          { path: "skills/:skillId", element: <StudentSkillDetail /> },
          { path: "verified", element: <StudentVerified /> },
          { path: "practical", element: <StudentPractical /> },
          { path: "portfolio", element: <StudentPortfolio /> },
          { path: "gap", element: <StudentSkillGap /> },
          { path: "grow", element: <StudentSkillGap /> },
          { path: "learn", element: <StudentLearnNext /> },
          { path: "reports", element: <StudentReports /> },
          { path: "projects", element: <StudentProjects /> },
          { path: "projects/new", element: <NewProject /> },
          { path: "projects/:projectId", element: <ProjectDetail /> },
          { path: "applications", element: <StudentApplications /> },
          { path: "jobs", element: <JobMarket /> },
        ],
      },
      {
        path: "/recruiter",
        element: (
          <RequireRole role="recruiter">
            <RequirePasswordSet>
              <Portal role="recruiter" nav={recruiterNav} />
            </RequirePasswordSet>
          </RequireRole>
        ),
        children: [
          { index: true, element: <RecruiterHome /> },
          { path: "company", element: <RecruiterCompany /> },
          { path: "jobs", element: <RecruiterJobs /> },
          { path: "jobs/:id", element: <RecruiterJobEditor /> },
          { path: "candidates", element: <RecruiterCandidates /> },
          { path: "candidates/:studentId", element: <RecruiterCandidate /> },
          { path: "compare", element: <RecruiterCompare /> },
        ],
      },
      {
        path: "/admin",
        element: (
          <RequireRole role="admin">
            <Portal role="admin" nav={adminNav} />
          </RequireRole>
        ),
        children: [
          { index: true, element: <AdminHome /> },
          { path: "assessments", element: <AdminAssessments /> },
          { path: "roles", element: <AdminRoles /> },
          { path: "companies", element: <AdminCompanies /> },
          { path: "recruiters", element: <AdminRecruiters /> },
          { path: "support", element: <AdminSupport /> },
          { path: "audit", element: <AdminAudit /> },
          { path: "practical", element: <AdminPractical /> },
          { path: "reviews", element: <AdminReviews /> },
        ],
      },
    ],
  },
])
