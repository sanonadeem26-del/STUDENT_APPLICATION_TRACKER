import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';

import Register from './App.jsx';
import Student from './student.jsx';
import AdminLogin from './admin.jsx';
import AdminDashboard from './admindashboard.jsx';
import AdminAllApplications from './adminAllApplications.jsx';
import AdminTeachers from './adminTeachers.jsx';

import Dashboard from './sdashboard.jsx';
import TDashboard from './tdashboard.jsx';
import TeacherAllApplications from './teacherAllApplications.jsx';

import RequireStudent from './components/RequireStudent.jsx';
import RequireTeacher from './components/RequireTeacher.jsx';
import RequireAdmin from './components/RequireAdmin.jsx';

import NewApplication from './newApplication.jsx';
import MyApplications from './myApplications.jsx';
import ApplicationPreview from './applicationPreview.jsx';

import TeacherApplicationDetail from './teacherApplicationDetail.jsx';
import StudentApplicationDetail from './studentApplicationDetail.jsx';

import PortalLeaveGuard from './components/PortalLeaveGuard.jsx';

const router = createBrowserRouter([
    { path: '/', element: <Register /> },
    { path: '/student', element: <Student /> },
    { path: '/teacher', element: <AdminLogin /> },
    { path: '/admin', element: <AdminLogin /> },

    {
        element: <PortalLeaveGuard role="student" />,
        children: [
            {
                path: '/sdashboard',
                element: (
                    <RequireStudent>
                        <Dashboard />
                    </RequireStudent>
                )
            },
            {
                path: '/my-applications',
                element: (
                    <RequireStudent>
                        <MyApplications />
                    </RequireStudent>
                )
            },
            {
                path: '/sdashboard/applications/:id',
                element: (
                    <RequireStudent>
                        <StudentApplicationDetail />
                    </RequireStudent>
                )
            },
            {
                path: '/new-application',
                element: (
                    <RequireStudent>
                        <NewApplication />
                    </RequireStudent>
                )
            },
            {
                path: '/application-preview',
                element: (
                    <RequireStudent>
                        <ApplicationPreview />
                    </RequireStudent>
                )
            },
        ],
    },

    {
        element: <PortalLeaveGuard role="teacher" />,
        children: [
            {
                path: '/tdashboard',
                element: (
                    <RequireTeacher>
                        <TDashboard />
                    </RequireTeacher>
                )
            },
            {
                path: '/tdashboard/all-applications',
                element: (
                    <RequireTeacher>
                        <TeacherAllApplications />
                    </RequireTeacher>
                )
            },
            {
                path: '/tdashboard/applications/:id',
                element: (
                    <RequireTeacher>
                        <TeacherApplicationDetail />
                    </RequireTeacher>
                )
            },
        ],
    },

    {
        element: <PortalLeaveGuard role="admin" />,
        children: [
            {
                path: '/admin/dashboard',
                element: (
                    <RequireAdmin>
                        <AdminDashboard key="admin-review" />
                    </RequireAdmin>
                )
            },
            {
                path: '/admin/applications',
                element: (
                    <RequireAdmin>
                        <AdminAllApplications />
                    </RequireAdmin>
                )
            },
            {
                path: '/admin/teachers',
                element: (
                    <RequireAdmin>
                        <AdminTeachers />
                    </RequireAdmin>
                )
            },
        ],
    },

    { path: '/admin-dashboard', element: <Navigate to="/admin/dashboard" replace /> },
    { path: '*', element: <Navigate to="/" replace /> },
]);

function Switch() {
    return <RouterProvider router={router} />;
}

export default Switch;