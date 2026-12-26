
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import { readApplicationAnalysisCache } from './lib/applicationAnalysisCache.js';
import uetLogo from './assets/logo.png';
import './admindashboard.css';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

function AdminDashboard() {
    const navigate = useNavigate();
    const location = useLocation();

    const [admin, setAdmin] = useState(null);
    const [applications, setApplications] = useState([]);
    const [teachers, setTeachers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [selectedApplication, setSelectedApplication] = useState(null);
    const [selectedTeacher, setSelectedTeacher] = useState('');
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const [actionLoading, setActionLoading] = useState(false);
    const [reviewAnalysis, setReviewAnalysis] = useState(null);
    const [reviewAnalysisWarnings, setReviewAnalysisWarnings] = useState([]);
    const [reviewAnalysisLoading, setReviewAnalysisLoading] = useState(false);
    const [reviewAnalysisError, setReviewAnalysisError] = useState('');
    const [editingAdminName, setEditingAdminName] = useState(false);
    const [adminNameDraft, setAdminNameDraft] = useState('');
    const [adminNameSaving, setAdminNameSaving] = useState(false);
    const [adminNameMessage, setAdminNameMessage] = useState('');
    const analysisRequestInFlight = useRef(false);

    async function saveAdminName(event) {
        event.preventDefault();
        if (!admin || adminNameSaving) return;

        const fullName = adminNameDraft.trim();
        if (!fullName) {
            setAdminNameMessage('Enter a name before saving.');
            return;
        }

        setAdminNameSaving(true);
        setAdminNameMessage('');
        try {
            const { data, error: updateError } = await supabase
                .from('admins')
                .update({ full_name: fullName })
                .eq('id', admin.id)
                .select('full_name')
                .maybeSingle();

            if (updateError) throw updateError;
            if (!data) {
                throw new Error('Supabase did not allow this profile name to be updated.');
            }

            setAdmin(current => ({ ...current, full_name: data.full_name }));
            setAdminNameDraft(data.full_name);
            setEditingAdminName(false);
            setAdminNameMessage('Name updated.');
        } catch (updateError) {
            setAdminNameMessage(updateError.message || 'Could not update your name.');
        } finally {
            setAdminNameSaving(false);
        }
    }

    async function analyzeSelectedApplication(application) {
        if (!application?.id || analysisRequestInFlight.current) return;

        analysisRequestInFlight.current = true;
        setReviewAnalysisLoading(true);
        setReviewAnalysisError('');

        try {
            const { data: { session } } = await supabase.auth.getSession();

            if (!session?.access_token) {
                throw new Error('Please sign in again.');
            }

            const response = await fetch(
                `${API_BASE_URL}/api/analyze-application`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${session.access_token}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        application_id: application.id
                    })
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(result.error || 'Analysis request failed.');
            }
            if (!result.analysis || typeof result.analysis !== 'object') {
                throw new Error('The analysis response was incomplete. Please retry.');
            }

            setReviewAnalysis(result.analysis);
            setReviewAnalysisWarnings(result.document_warnings || []);

        } catch (err) {
            setReviewAnalysisError(err.message || 'Could not analyze this application. Please retry.');
        } finally {
            analysisRequestInFlight.current = false;
            setReviewAnalysisLoading(false);
        }
    }

    function renderAnalysisList(items) {
        const entries = Array.isArray(items) ? items.filter(item => typeof item === 'string' && item.trim()) : [];
        return entries.length
            ? <ul>{entries.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
            : <p>None identified.</p>;
    }

    const loadDashboard = useCallback(async () => {
        setLoading(true);
        setError('');

        try {
            const {
                data: authData,
                error: authError
            } = await supabase.auth.getUser();

            if (authError) throw authError;

            if (!authData.user) {
                navigate('/admin', { replace: true });
                return;
            }

            // Verify department admin
            const [adminResult, departmentAdminResult] = await Promise.all([
                supabase
                    .from('admins')
                    .select('id, full_name, email')
                    .eq('id', authData.user.id)
                    .maybeSingle(),
                supabase
                    .from('department_admins')
                    .select('department')
                    .eq('id', authData.user.id)
                    .maybeSingle(),
            ]);

            if (adminResult.error) throw adminResult.error;
            if (departmentAdminResult.error) throw departmentAdminResult.error;

            if (!adminResult.data || !departmentAdminResult.data) {
                await supabase.auth.signOut({ scope: 'local' });
                navigate('/admin', { replace: true });
                return;
            }

            const adminData = {
                ...adminResult.data,
                department: departmentAdminResult.data.department,
            };

            setAdmin(adminData);

            // Fetch department students
            const {
                data: studentData,
                error: studentError
            } = await supabase
                .from('students')
                .select('id, student_number, full_name, email, department')
                .ilike('department', adminData.department.trim());

            if (studentError) throw studentError;

            const students = studentData || [];
            const studentIds = students.map(student => student.id);

            // Fetch department teachers FIRST
            const {
                data: teacherData,
                error: teacherError
            } = await supabase
                .from('teachers')
                .select('id, full_name, email, department')
                .ilike('department', adminData.department.trim())
                .order('full_name');

            if (teacherError) throw teacherError;

            const teacherList = teacherData || [];
            setTeachers(teacherList);

            // Create a teacher lookup using normalized IDs
            const teacherMap = {};

            teacherList.forEach(teacher => {
                teacherMap[String(teacher.id).trim().toLowerCase()] = teacher;
            });

            // Fetch applications
            let applicationData = [];

            if (studentIds.length > 0) {
                const {
                    data,
                    error: applicationError
                } = await supabase
                    .from('applications')
                    .select('*')
                    .in('student_id', studentIds)
                    .order('created_at', { ascending: false });

                if (applicationError) throw applicationError;

                applicationData = data || [];
            }

            // Create student lookup
            const studentMap = {};

            students.forEach(student => {
                studentMap[String(student.id)] = student;
            });

            // Attach student AND teacher information to every application
            const completeApplications = applicationData.map(app => {
                const assignedId = app.assigned_to
                    ? String(app.assigned_to).trim().toLowerCase()
                    : '';

                const assignedTeacher = assignedId
                    ? teacherMap[assignedId] || null
                    : null;

                return {
                    ...app,
                    student: studentMap[String(app.student_id)] || null,
                    assigned_teacher: assignedTeacher,
                    assignment_status: app.assigned_to
                        ? assignedTeacher
                            ? 'Assigned'
                            : 'Assigned (Teacher details unavailable)'
                        : 'Not Assigned'
                };
            });

            console.log(
                'APPLICATION ASSIGNMENT DETAILS:',
                completeApplications.map(app => ({
                    subject: app.subject,
                    assigned_to: app.assigned_to,
                    assignment_status: app.assignment_status,
                    assigned_teacher: app.assigned_teacher?.full_name
                }))
            );

            setApplications(completeApplications);

        } catch (err) {
            console.error('Admin dashboard error:', err);
            setError(err.message || 'Unable to load dashboard.');
        } finally {
            setLoading(false);
        }
    }, [navigate]);

    useEffect(() => {
        loadDashboard();
    }, [loadDashboard]);

    useEffect(() => {
        if (!admin || !location.state?.openAdminNameEditor) return;

        setAdminNameDraft(admin.full_name || '');
        setAdminNameMessage('');
        setEditingAdminName(true);
        navigate(location.pathname, { replace: true, state: null });
    }, [admin, location.key, location.pathname, location.state, navigate]);

    // Applications waiting for first assignment
    const unassignedApplications = applications.filter(
        app => !app.assigned_to
    );

    // One-time teacher assignment
    async function assignTeacher(application) {
        if (!application || actionLoading) return;

        if (application.assigned_to) {
            setError('This application has already been assigned.');
            return;
        }

        if (!selectedTeacher) {
            setError('Please select a teacher first.');
            return;
        }

        const teacher = teachers.find(
            item => String(item.id) === String(selectedTeacher)
        );

        if (!teacher) {
            setError('Selected teacher was not found.');
            return;
        }

        const confirmed = window.confirm(
            `Assign "${application.subject}" to ${teacher.full_name}? This assignment cannot be changed later.`
        );

        if (!confirmed) return;

        setActionLoading(true);
        setError('');

        try {
            const { data: updatedApplication, error: updateError } = await supabase
                .from('applications')
                .update({
                    assigned_to: teacher.id
                })
                .eq('id', application.id)
                .is('assigned_to', null)
                .select('id, assigned_to')
                .maybeSingle();

            if (updateError) throw updateError;

            if (!updatedApplication) {
                throw new Error(
                    'This application has already been assigned. Please refresh.'
                );
            }

            // Notify student
            const { error: notificationError } = await supabase
                .from('notifications')
                .insert({
                    recipient_id: application.student_id,
                    application_id: application.id,
                    title: 'Application Assigned',
                    message: `Your application "${application.subject}" has been assigned to ${teacher.full_name}.`,
                    read_at: null
                });

            if (notificationError) {
                console.error('Assignment notification error:', notificationError);
            }

            setSelectedApplication(null);
            setSelectedTeacher('');

            await loadDashboard();

        } catch (err) {
            console.error('Teacher assignment error:', err);
            setError(err.message || 'Unable to assign teacher.');
        } finally {
            setActionLoading(false);
        }
    }

    // Approve or reject application
    async function updateApplication(application, newStatus) {
        if (!application || actionLoading) return;

        const confirmed = window.confirm(
            `Are you sure you want to ${newStatus === 'Rejected' ? 'reject' : 'approve'} this application?`
        );

        if (!confirmed) return;

        setActionLoading(true);
        setError('');

        try {
            const { error: updateError } = await supabase
                .from('applications')
                .update({
                    status: newStatus
                })
                .eq('id', application.id);

            if (updateError) throw updateError;

            const { error: notificationError } = await supabase
                .from('notifications')
                .insert({
                    recipient_id: application.student_id,
                    application_id: application.id,
                    title: `Application ${newStatus}`,
                    message: `Your application "${application.subject}" has been ${newStatus.toLowerCase()} by your department admin.`,
                    read_at: null
                });

            if (notificationError) {
                console.error('Student notification error:', notificationError);
            }

            setSelectedApplication(null);
            await loadDashboard();

        } catch (err) {
            console.error('Application update error:', err);
            setError(err.message || 'Unable to update application.');
        } finally {
            setActionLoading(false);
        }
    }

    async function handleLogout() {
        try {
            const { error: logoutError } = await supabase.auth.signOut();

            if (logoutError) throw logoutError;

            navigate('/admin', { replace: true });

        } catch (err) {
            setError(err.message || 'Unable to log out.');
        }
    }

    // Search and filter all applications
    const filteredApplications = applications.filter(app => {
        const needsReview = !app.assigned_to && (app.status || 'pending').toLowerCase() === 'pending';
        const matchesFilter =
            filter === 'all' ||
            (app.status || '').toLowerCase() === filter;

        const searchText = search.toLowerCase();

        const matchesSearch =
            (app.subject || '').toLowerCase().includes(searchText) ||
            (app.student?.full_name || '').toLowerCase().includes(searchText) ||
            (app.application_type || '').toLowerCase().includes(searchText) ||
            (app.student?.student_number || '').toLowerCase().includes(searchText) ||
            (app.assigned_teacher?.full_name || '').toLowerCase().includes(searchText);

        return needsReview && matchesFilter && matchesSearch;
    });
    const recentApplications = filteredApplications.slice(0, 5);

    const countStatus = status =>
        applications.filter(
            app => (app.status || '').toLowerCase() === status
        ).length;

    // Teacher statistics
    const getTeacherStats = teacher => {
        const assigned = applications.filter(
            app => String(app.assigned_to) === String(teacher.id)
        );

        return {
            total: assigned.length,
            pending: assigned.filter(
                app => (app.status || '').toLowerCase() === 'pending'
            ).length,
            approved: assigned.filter(
                app => (app.status || '').toLowerCase() === 'approved'
            ).length,
            rejected: assigned.filter(
                app => (app.status || '').toLowerCase() === 'rejected'
            ).length
        };
    };

    if (loading) {
        return (
            <div className="admin-loading">
                <div className="admin-spinner"></div>
                <p>Loading Admin Dashboard...</p>
            </div>
        );
    }

    if (!admin) return null;

    return (
        <div className="admin-layout">

            <aside className="admin-sidebar">

                <div className="admin-brand">
                    <img
                        className="admin-teacher-logo"
                        src={uetLogo}
                        alt="UET Lahore"
                    />
                    <div>
                        <h2>UET Lahore</h2>
                        <span>Department Admin</span>
                    </div>
                </div>

                <div className="admin-profile">
                    <div className="admin-avatar">
                        {admin.full_name?.charAt(0)?.toUpperCase() || 'A'}
                    </div>
                    <div>
                        <strong>{admin.full_name}</strong>
                        <span>Department Admin</span>
                    </div>
                </div>

                <nav className="admin-navigation">
                    <Link to="/admin/dashboard" className={location.pathname === '/admin/dashboard' ? 'active' : ''}>
                        <span>▦</span> Recent Applications
                    </Link>
                    <Link to="/admin/applications">
                        <span>▤</span> All Applications
                    </Link>
                    <Link to="/admin/teachers">
                        <span>♙</span> Teachers
                    </Link>
                    <button
                        className="admin-profile-nav"
                        type="button"
                        onClick={() => {
                            setAdminNameDraft(admin.full_name || '');
                            setAdminNameMessage('');
                            setEditingAdminName(true);
                        }}
                    >
                        <span>♙</span> Profile
                    </button>
                </nav>

                <button
                    className="admin-logout"
                    onClick={handleLogout}
                >
                    ↪ Logout
                </button>

            </aside>

            <main className="admin-main">

                <header className="admin-topbar">
                    <div>
                        <h1>Your Review Required </h1>
                        <p>{admin.department} Department</p>
                        <div className="admin-topbar-account">
                            <span>{admin.full_name}</span>
                            {adminNameMessage && <span className="admin-name-status" role="status">{adminNameMessage}</span>}
                        </div>
                    </div>

                    <button
                        className="admin-refresh"
                        onClick={loadDashboard}
                        disabled={loading}
                    >
                        ↻ Refresh
                    </button>
                </header>

                {error && (
                    <div className="admin-error" role="alert">
                        {error}
                        <button onClick={() => setError('')}>×</button>
                    </div>
                )}

                {/* DASHBOARD STATISTICS */}

                <section id="dashboard" className="admin-stat-grid">

                    <div className="admin-stat-card blue">
                        <span>Unassigned Applications</span>
                        <strong>{unassignedApplications.length}</strong>
                        <small>Waiting for teacher assignment</small>
                    </div>

                    <div className="admin-stat-card orange">
                        <span>Pending</span>
                        <strong>{countStatus('pending')}</strong>
                        <small>All department applications</small>
                    </div>

                    <div className="admin-stat-card green">
                        <span>Approved</span>
                        <strong>{countStatus('approved')}</strong>
                        <small>Approved applications</small>
                    </div>

                    <div className="admin-stat-card red">
                        <span>Rejected</span>
                        <strong>{countStatus('rejected')}</strong>
                        <small>Rejected applications</small>
                    </div>

                </section>

                {/* NEW / UNASSIGNED APPLICATIONS */}

                <section className="admin-section">

                    <div className="admin-section-heading">
                        <div>
                            <h2>New Applications</h2>
                            <p>Applications waiting for teacher assignment.</p>
                        </div>
                    </div>

                    <div className="admin-table-wrapper">
                        <table className="admin-table">

                            <thead>
                                <tr>
                                    <th>Student</th>
                                    <th>Application</th>
                                    <th>Urgency</th>
                                    <th>Status</th>
                                    <th>Assignment</th>
                                    <th aria-label="View"></th>
                                </tr>
                            </thead>

                            <tbody>
                                {unassignedApplications.map(app => (
                                    <tr key={app.id}>
                                        <td>
                                            <strong>{app.student?.full_name || 'Unknown'}</strong>
                                            <small>{app.student?.student_number || 'No student ID'}</small>
                                        </td>

                                        <td>
                                            <strong>{app.subject}</strong>
                                            <small>{app.application_type}</small>
                                        </td>

                                        <td>
                                            <span className={`admin-urgency ${(app.urgency || '').toLowerCase()}`}>
                                                {app.urgency || 'Normal'}
                                            </span>
                                        </td>

                                        <td>
                                            <span className={`admin-status ${(app.status || 'pending').toLowerCase()}`}>
                                                {app.status || 'Pending'}
                                            </span>
                                        </td>

                                        <td>
                                            <span className="admin-status pending">
                                                Not Assigned
                                            </span>
                                        </td>

                                        <td>
                                            <button
                                                className="admin-view-button"
                                                onClick={() => {
                                                    setSelectedApplication(app);
                                                    setSelectedTeacher('');
                                                    setError('');
                                                    const savedAnalysis = readApplicationAnalysisCache(app.ai_summary);
                                                    setReviewAnalysis(savedAnalysis?.analysis || null);
                                                    setReviewAnalysisWarnings(savedAnalysis?.document_warnings || []);
                                                    setReviewAnalysisError('');
                                                }}
                                            >
                                                View
                                            </button>
                                        </td>
                                    </tr>
                                ))}

                                {unassignedApplications.length === 0 && (
                                    <tr>
                                        <td colSpan="6" className="admin-empty">
                                            No unassigned applications.
                                        </td>
                                    </tr>
                                )}
                            </tbody>

                        </table>
                    </div>

                </section>

                {/* ALL APPLICATIONS

                <section id="applications" className="admin-section">

                    <div className="admin-section-heading">
                        <div>
                            <h2>All Applications</h2>
                            <p>View assigned and unassigned applications.</p>
                        </div>
                    </div>

                    <div className="admin-toolbar">

                        <input
                            type="search"
                            placeholder="Search student, application or teacher..."
                            value={search}
                            onChange={event => setSearch(event.target.value)}
                        />

                        <select
                            value={filter}
                            onChange={event => setFilter(event.target.value)}
                        >
                            <option value="all">All Applications</option>
                            <option value="pending">Pending</option>
                            <option value="approved">Approved</option>
                            <option value="rejected">Rejected</option>
                        </select>

                    </div>

                    <div className="admin-table-wrapper">
                        <table className="admin-table">

                            <thead>
                                <tr>
                                    <th>Student</th>
                                    <th>Application</th>
                                    <th>Urgency</th>
                                    <th>Status</th>
                                    <th>Assignment Status</th>
                                    <th>Assigned Teacher</th>
                                    <th aria-label="View"></th>
                                </tr>
                            </thead>

                            <tbody>
                                {recentApplications.map(app => (
                                    <tr key={app.id}>

                                        <td>
                                            <strong>{app.student?.full_name || 'Unknown'}</strong>
                                            <small>{app.student?.student_number || 'No student ID'}</small>
                                        </td>

                                        <td>
                                            <strong>{app.subject}</strong>
                                            <small>{app.application_type}</small>
                                        </td>

                                        <td>
                                            <span className={`admin-urgency ${(app.urgency || '').toLowerCase()}`}>
                                                {app.urgency || 'Normal'}
                                            </span>
                                        </td>

                                        <td>
                                            <span className={`admin-status ${(app.status || 'pending').toLowerCase()}`}>
                                                {app.status || 'Pending'}
                                            </span>
                                        </td>

                                        <td>
                                            <span className={`admin-status ${app.assigned_to ? 'approved' : 'pending'
                                                }`}>
                                                {app.assignment_status}
                                            </span>
                                        </td>

                                        <td>
                                            <strong>
                                                {app.assigned_teacher?.full_name ||
                                                    (app.assigned_to
                                                        ? 'Teacher details unavailable'
                                                        : '—')}
                                            </strong>

                                            {app.assigned_teacher?.email && (
                                                <small>{app.assigned_teacher.email}</small>
                                            )}
                                        </td>

                                        <td>
                                            <button
                                                className="admin-view-button"
                                                onClick={() => {
                                                    setSelectedApplication(app);
                                                    setSelectedTeacher('');
                                                    setError('');
                                                    const savedAnalysis = readApplicationAnalysisCache(app.ai_summary);
                                                    setReviewAnalysis(savedAnalysis?.analysis || null);
                                                    setReviewAnalysisWarnings(savedAnalysis?.document_warnings || []);
                                                    setReviewAnalysisError('');
                                                }}
                                            >
                                                View
                                            </button>
                                        </td>

                                    </tr>
                                ))}

                                {recentApplications.length === 0 && (
                                    <tr>
                                        <td colSpan="7" className="admin-empty">
                                            No applications found.
                                        </td>
                                    </tr>
                                )}
                            </tbody>

                        </table>
                    </div>

                </section> */}

                {/* TEACHERS */}

                <section id="teachers" className="admin-section">

                    <div className="admin-section-heading">
                        <div>
                            <h2>Department Teachers</h2>
                            <p>Track teachers and their assigned applications.</p>
                        </div>

                        <span className="admin-teacher-count">
                            {teachers.length} Teachers
                        </span>
                    </div>

                    <div className="admin-teacher-grid">

                        {teachers.map(teacher => {
                            const stats = getTeacherStats(teacher);

                            return (
                                <div className="admin-teacher-card" key={teacher.id}>

                                    <div className="admin-avatar">
                                        {teacher.full_name?.charAt(0)?.toUpperCase() || 'T'}
                                    </div>

                                    <div>
                                        <strong>{teacher.full_name}</strong>
                                        <p>{teacher.email}</p>
                                        <small>{teacher.department}</small>
                                    </div>

                                    <div className="admin-teacher-stats">
                                        <div>
                                            <strong>{stats.total}</strong>
                                            <small>Assigned</small>
                                        </div>

                                        <div>
                                            <strong>{stats.pending}</strong>
                                            <small>Pending</small>
                                        </div>

                                        <div>
                                            <strong>{stats.approved}</strong>
                                            <small>Approved</small>
                                        </div>

                                        <div>
                                            <strong>{stats.rejected}</strong>
                                            <small>Rejected</small>
                                        </div>
                                    </div>

                                </div>
                            );
                        })}

                        {teachers.length === 0 && (
                            <p className="admin-empty">
                                No teachers registered in this department yet.
                            </p>
                        )}

                    </div>

                </section>

            </main>

            {editingAdminName && (
                <div
                    className="admin-name-modal-overlay"
                    onClick={() => {
                        if (!adminNameSaving) setEditingAdminName(false);
                    }}
                >
                    <section
                        className="admin-name-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="admin-name-modal-title"
                        onClick={event => event.stopPropagation()}
                    >
                        <h2 id="admin-name-modal-title">Edit Name</h2>
                        <form onSubmit={saveAdminName}>
                            <label htmlFor="admin-profile-name">Full name</label>
                            <input
                                id="admin-profile-name"
                                type="text"
                                value={adminNameDraft}
                                onChange={event => setAdminNameDraft(event.target.value)}
                                autoComplete="name"
                                autoFocus
                                disabled={adminNameSaving}
                            />
                            {adminNameMessage && <p className="admin-name-modal-message" role="alert">{adminNameMessage}</p>}
                            <div className="admin-name-edit-actions">
                                <button className="admin-approve-button" type="submit" disabled={adminNameSaving}>
                                    {adminNameSaving ? 'Saving…' : 'Save name'}
                                </button>
                                <button
                                    className="admin-name-cancel"
                                    type="button"
                                    disabled={adminNameSaving}
                                    onClick={() => {
                                        setAdminNameDraft(admin.full_name || '');
                                        setAdminNameMessage('');
                                        setEditingAdminName(false);
                                    }}
                                >
                                    Cancel
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            )}

            {/* APPLICATION DETAILS MODAL */}

            {selectedApplication && (
                <div
                    className="admin-modal-overlay"
                    onClick={() => {
                        if (!actionLoading) {
                            setSelectedApplication(null);
                        }
                    }}
                >

                    <div
                        className="admin-modal"
                        onClick={event => event.stopPropagation()}
                    >

                        <div className="admin-modal-heading">
                            <div>
                                <h2>Review Application</h2>
                                <p>Analyze and choose an action for this application.</p>
                            </div>

                            <button
                                disabled={actionLoading}
                                onClick={() => setSelectedApplication(null)}
                            >
                                ×
                            </button>
                        </div>

                        <details className="admin-full-application">
                            <summary>View Full Application</summary>
                            <div className="admin-application-details">
                                <p><strong>Student:</strong> {selectedApplication.student?.full_name || 'Unknown'}</p>
                                <p><strong>Student ID:</strong> {selectedApplication.student?.student_number || 'Not provided'}</p>
                                <p><strong>Application Type:</strong> {selectedApplication.application_type}</p>
                                <p><strong>Subject:</strong> {selectedApplication.subject}</p>
                                <p><strong>Content:</strong></p>
                                <div className="admin-application-content">
                                    {selectedApplication.content || 'No application content.'}
                                </div>
                            </div>
                        </details>

                        <div className="admin-ai-review">
                            <h3>AI Application Intelligence</h3>
                            <button
                                type="button"
                                className="admin-approve-button"
                                onClick={() => analyzeSelectedApplication(selectedApplication)}
                                disabled={reviewAnalysisLoading}
                                aria-busy={reviewAnalysisLoading}
                            >
                                {reviewAnalysisLoading
                                    ? 'Analyzing application…'
                                    : reviewAnalysis
                                        ? 'Regenerate Analysis'
                                        : reviewAnalysisError
                                            ? 'Retry Analysis'
                                            : 'Analyze Application'}
                            </button>
                            {reviewAnalysisError && <p className="admin-analysis-error" role="alert">{reviewAnalysisError}</p>}
                            {reviewAnalysisLoading && <p role="status">Analyzing the application text…</p>}
                            {reviewAnalysisWarnings.map((item, index) => <p className="admin-analysis-warning" role="status" key={`${item.code}-${index}`}>{item.message}</p>)}
                            {reviewAnalysis && !reviewAnalysisLoading && <div className="admin-analysis-results" aria-live="polite">
                                <h4>Application summary</h4>
                                <p>{reviewAnalysis.application_summary || 'No summary was returned.'}</p>
                                <h4>Main issue</h4>
                                <p>{reviewAnalysis.main_issue || 'No main issue was identified.'}</p>
                                <h4>Detected category</h4>
                                <p>{reviewAnalysis.detected_category || 'Not identified.'}</p>
                                <h4>Recommendations</h4>
                                {renderAnalysisList(reviewAnalysis.recommended_next_steps)}
                                <h4>Important information</h4>
                                {renderAnalysisList(reviewAnalysis.important_information)}
                                <h4>Missing information</h4>
                                {renderAnalysisList(reviewAnalysis.missing_information)}
                                <h4>Unclear details</h4>
                                {renderAnalysisList(reviewAnalysis.unclear_details)}
                                <h4>Suggested questions</h4>
                                {renderAnalysisList(reviewAnalysis.suggested_questions)}
                                <h4>Recommended urgency</h4>
                                <p>{reviewAnalysis.urgency_recommendation || 'Normal'}</p>
                                <h4>Urgency reasoning</h4>
                                <p>{reviewAnalysis.urgency_reasoning || 'No urgency reason was returned.'}</p>
                            </div>}
                        </div>

                        {/* Show assignment controls only if not assigned */}

                        {!selectedApplication.assigned_to && (

                            <div className="admin-forward-box">

                                <h3>Assign to Teacher</h3>

                                <p>
                                    Select a teacher from your department.
                                    Assignment cannot be changed later.
                                </p>

                                <select
                                    aria-label="Select application teacher"
                                    value={selectedTeacher}
                                    onChange={event => setSelectedTeacher(event.target.value)}
                                    disabled={actionLoading}
                                >
                                    <option value="">Select a teacher</option>

                                    {teachers.map(teacher => (
                                        <option key={teacher.id} value={teacher.id}>
                                            {teacher.full_name} · {teacher.department}
                                        </option>
                                    ))}
                                </select>

                                <button
                                    className="admin-approve-button"
                                    onClick={() => assignTeacher(selectedApplication)}
                                    disabled={actionLoading || !selectedTeacher}
                                >
                                    {actionLoading ? 'Saving...' : 'Assign to Teacher'}
                                </button>

                            </div>

                        )}

                        {selectedApplication.assigned_to && (
                            <div className="admin-forward-box">
                                <h3>Already Assigned</h3>
                                <p>
                                    This application has already been assigned to{' '}
                                    <strong>
                                        {selectedApplication.assigned_teacher?.full_name ||
                                            'a teacher whose details are unavailable'}
                                    </strong>.
                                    Reassignment is disabled.
                                </p>
                            </div>
                        )}

                        <div className="admin-decision-buttons">

                            <button
                                className="admin-approve-button"
                                onClick={() => updateApplication(selectedApplication, 'Approved')}
                                disabled={actionLoading}
                            >
                                Approve
                            </button>

                            <button
                                className="admin-reject-button"
                                onClick={() => updateApplication(selectedApplication, 'Rejected')}
                                disabled={actionLoading}
                            >
                                Reject
                            </button>

                        </div>

                    </div>
                </div>
            )}

        </div>
    );
}

export default AdminDashboard;
