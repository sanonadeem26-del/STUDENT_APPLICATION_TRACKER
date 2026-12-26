import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import uetLogo from './assets/logo.png';
import './admindashboard.css';
import './adminTeachers.css';

function AdminTeachers() {
    const navigate = useNavigate();
    const [admin, setAdmin] = useState(null);
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        async function load() {
            try {
                const { data: { user }, error: authError } = await supabase.auth.getUser();
                if (authError) throw authError;
                if (!user) { navigate('/admin', { replace: true }); return; }

                const [adminResult, departmentAdminResult] = await Promise.all([
                    supabase.from('admins').select('id, full_name').eq('id', user.id).maybeSingle(),
                    supabase.from('department_admins').select('department').eq('id', user.id).maybeSingle(),
                ]);
                if (adminResult.error) throw adminResult.error;
                if (departmentAdminResult.error) throw departmentAdminResult.error;
                if (!adminResult.data || !departmentAdminResult.data) { navigate('/admin', { replace: true }); return; }
                const adminData = { ...adminResult.data, department: departmentAdminResult.data.department };

                const [{ data: teachers, error: teachersError }, { data: students, error: studentsError }] = await Promise.all([
                    supabase.from('teachers').select('id, full_name, email, department').eq('department', adminData.department).order('full_name'),
                    supabase.from('students').select('id, full_name, student_number').eq('department', adminData.department),
                ]);
                if (teachersError) throw teachersError;
                if (studentsError) throw studentsError;

                const studentIds = (students || []).map(student => student.id);
                let applications = [];
                if (studentIds.length) {
                    const { data, error: applicationsError } = await supabase
                        .from('applications').select('id, subject, application_type, status, assigned_to, student_id, created_at')
                        .in('student_id', studentIds).order('created_at', { ascending: false });
                    if (applicationsError) throw applicationsError;
                    applications = data || [];
                }

                if (active) {
                    setAdmin(adminData);
                    const studentMap = Object.fromEntries((students || []).map(student => [student.id, student]));
                    const applicationMap = Object.fromEntries(applications.map(app => [app.id, { ...app, student: studentMap[app.student_id] }]));
                    setRows((teachers || []).map(teacher => ({
                        ...teacher,
                        applications: applications.filter(app => app.assigned_to === teacher.id).map(app => applicationMap[app.id]),
                    })));
                }
            } catch (loadError) {
                if (active) setError(loadError.message || 'Could not load department teachers.');
            } finally {
                if (active) setLoading(false);
            }
        }
        load();
        return () => { active = false; };
    }, [navigate]);

    async function logout() {
        await supabase.auth.signOut({ scope: 'local' });
        navigate('/admin', { replace: true });
    }

    if (loading) return <main className="admin-loading-page">Loading department teachers…</main>;

    return <div className="admin-layout">
        <aside className="admin-sidebar">
            <div className="admin-brand"><img className="admin-teacher-logo" src={uetLogo} alt="UET Lahore" /><div><h2>UET Lahore</h2><span>Department Admin</span></div></div>
            <div className="admin-profile"><div className="admin-avatar">{admin?.full_name?.[0] || 'A'}</div><div><strong>{admin?.full_name}</strong><span>Department Admin</span></div></div>
            <nav className="admin-navigation">
                <Link to="/admin/dashboard"><span>▦</span> Recent Applications</Link>
                <Link to="/admin/applications"><span>▤</span> All Applications</Link>
                <Link to="/admin/teachers" className="active"><span>♙</span> Teachers</Link>
                <Link to="/admin/dashboard" state={{ openAdminNameEditor: true }}><span>♙</span> Profile</Link>
            </nav>
            <button className="admin-logout" onClick={logout}>↪ Logout</button>
        </aside>
        <main className="admin-main">
            <header className="admin-topbar"><div><h1>Department Teachers</h1><p>{admin?.department} Department</p></div><span className="admin-user-name">{admin?.full_name}</span></header>
            {error && <div className="admin-error" role="alert">{error}</div>}
            <section className="admin-section admin-teacher-monitor">
                <div className="admin-section-heading"><div><h2>Teacher assignments</h2><p>Track assigned applications and their current status.</p></div></div>
                <div className="admin-table-wrapper">
                    <table className="admin-table">
                        <thead><tr><th>Teacher</th><th>Application</th><th>Student</th><th>Status</th></tr></thead>
                        <tbody>
                            {rows.flatMap(teacher => teacher.applications.length
                                ? teacher.applications.map(app => <tr key={`${teacher.id}-${app.id}`}>
                                    <td><strong>{teacher.full_name}</strong><small>{teacher.email}</small></td>
                                    <td><strong>{app.subject || 'Untitled application'}</strong><small>{app.application_type || 'Application'}</small></td>
                                    <td><strong>{app.student?.full_name || 'Unknown student'}</strong><small>{app.student?.student_number || ''}</small></td>
                                    <td><span className={`admin-status ${(app.status || 'pending').toLowerCase()}`}>{app.status || 'Pending'}</span></td>
                                </tr>)
                                : [<tr key={`${teacher.id}-none`}><td><strong>{teacher.full_name}</strong><small>{teacher.email}</small></td><td colSpan="3" className="admin-empty">No applications assigned</td></tr>]
                            )}
                            {rows.length === 0 && <tr><td colSpan="4" className="admin-empty">No teachers found in this department.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </section>
        </main>
    </div>;
}

export default AdminTeachers;
