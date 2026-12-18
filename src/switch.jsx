import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import Register from './App.jsx';
import Student from './student.jsx';
import Teacher from './teacher.jsx';
import Dashboard from './sdashboard.jsx';
import TDashboard from './tdashboard.jsx';
import RequireStudent from './components/RequireStudent.jsx';
import NewApplication from './newApplication.jsx';
import AdminLogin from './admin.jsx';
import AdminDashboard from './admindashboard.jsx';
import RequireAdmin from './components/RequireAdmin.jsx';
import RequireTeacher from './components/RequireTeacher.jsx';
import TeacherApplicationDetail from './teacherApplicationDetail.jsx';
import StudentApplicationDetail from './studentApplicationDetail.jsx';
import PortalLeaveGuard from './components/PortalLeaveGuard.jsx';

const router = createBrowserRouter([
    { path: '/', element: <Register /> },
    { path: '/student', element: <Student /> },
    { path: '/teacher', element: <Teacher /> },
    {
        element: <PortalLeaveGuard role="student" />,
        children: [
            { path: '/sdashboard', element: <RequireStudent><Dashboard /></RequireStudent> },
            { path: '/sdashboard/applications/:id', element: <RequireStudent><StudentApplicationDetail /></RequireStudent> },
            { path: '/new-application', element: <RequireStudent><NewApplication /></RequireStudent> },
        ],
    },
    {
        element: <PortalLeaveGuard role="teacher" />,
        children: [
            { path: '/tdashboard', element: <RequireTeacher><TDashboard /></RequireTeacher> },
            { path: '/tdashboard/applications/:id', element: <RequireTeacher><TeacherApplicationDetail /></RequireTeacher> },
        ],
    },
    { path: '/admin', element: <AdminLogin /> },
    {
        element: <PortalLeaveGuard role="admin" />,
        children: [
            { path: '/admin/dashboard', element: <RequireAdmin><AdminDashboard /></RequireAdmin> },
        ],
    },
]);

function Switch() {
    return <RouterProvider router={router} />;
}

export default Switch;
