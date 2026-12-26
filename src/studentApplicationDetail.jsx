
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from './lib/supabaseClient';
import uetLogo from './assets/logo.png';
import NotificationBell from './components/NotificationBell.jsx';
import './sdashboard.css';
import './studentApplicationDetail.css';

function formatDate(value) {
    return new Date(value).toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatFileSize(size) {
    if (!Number.isFinite(size)) return 'Size unavailable';
    return size < 1024 * 1024
        ? `${(size / 1024).toFixed(0)} KB`
        : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function StudentApplicationDetail() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [application, setApplication] = useState(null);
    const [studentName, setStudentName] = useState('');
    const [assignedTeacherName, setAssignedTeacherName] = useState('');
    const [comments, setComments] = useState([]);
    const [attachments, setAttachments] = useState([]);
    const [attachmentsLoading, setAttachmentsLoading] = useState(true);
    const [attachmentsError, setAttachmentsError] = useState('');
    const [downloadingPath, setDownloadingPath] = useState('');
    const [downloadErrors, setDownloadErrors] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;

        async function load() {
            setLoading(true);
            setError('');
            setAttachments([]);
            setAttachmentsError('');
            setAttachmentsLoading(true);
            setDownloadErrors({});

            try {
                const { data: auth, error: authError } =
                    await supabase.auth.getUser();

                if (authError || !auth.user) {
                    navigate('/student', { replace: true });
                    return;
                }

                const [profileResult, applicationResult] = await Promise.all([
                    supabase
                        .from('students')
                        .select('full_name')
                        .eq('id', auth.user.id)
                        .maybeSingle(),

                    supabase
                        .from('applications')
                        .select('id, application_type, subject, content, created_at, updated_at, assigned_to, status')
                        .eq('id', id)
                        .eq('student_id', auth.user.id)
                        .maybeSingle(),
                ]);

                if (profileResult.error) throw profileResult.error;
                if (applicationResult.error) throw applicationResult.error;
                if (!applicationResult.data) {
                    throw new Error('Application not found.');
                }

                const data = applicationResult.data;

                let teacherName = '';
                if (data.assigned_to) {
                    const { data: teacher, error: teacherError } =
                        await supabase
                            .from('teachers')
                            .select('full_name')
                            .eq('id', data.assigned_to)
                            .maybeSingle();

                    if (teacherError) {
                        console.warn('Could not load the assigned teacher name.');
                    } else {
                        teacherName = teacher?.full_name || '';
                    }
                }

                const { data: commentData, error: commentError } =
                    await supabase
                        .from('application_comments')
                        .select('id, reviewer_id, comment, created_at')
                        .eq('application_id', data.id)
                        .order('created_at', { ascending: false });

                if (commentError) throw commentError;

                if (active) {
                    setStudentName(profileResult.data?.full_name || '');
                    setApplication(data);
                    setAssignedTeacherName(teacherName);
                    setComments(commentData ?? []);
                }

                try {
                    const { data: folders, error: foldersError } =
                        await supabase.storage
                            .from('application-attachments')
                            .list(data.id, { limit: 100 });

                    if (foldersError) throw foldersError;

                    const attachmentFolders = (folders ?? []).filter(
                        item => !item.id && !item.metadata
                    );

                    const attachmentGroups = await Promise.all(
                        attachmentFolders.map(async folder => {
                            const { data: files, error: filesError } =
                                await supabase.storage
                                    .from('application-attachments')
                                    .list(`${data.id}/${folder.name}`, {
                                        limit: 100,
                                    });

                            if (filesError) throw filesError;

                            return (files ?? [])
                                .filter(file => file.id)
                                .map(file => ({
                                    name: file.name,
                                    path: `${data.id}/${folder.name}/${file.name}`,
                                    size: file.metadata?.size,
                                }));
                        })
                    );

                    if (active) {
                        setAttachments(attachmentGroups.flat());
                    }
                } catch (storageError) {
                    if (active) {
                        setAttachmentsError(
                            storageError.message ||
                            'Could not load documents for this application.'
                        );
                    }
                }
            } catch (loadError) {
                if (active) {
                    setError(
                        loadError.message || 'Could not load this application.'
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                    setAttachmentsLoading(false);
                }
            }
        }

        load();

        return () => {
            active = false;
        };
    }, [id, navigate]);

    async function downloadAttachment(attachment) {
        setDownloadingPath(attachment.path);
        setDownloadErrors(current => ({
            ...current,
            [attachment.path]: '',
        }));

        try {
            const { data, error: downloadError } = await supabase.storage
                .from('application-attachments')
                .download(attachment.path);

            if (downloadError) throw downloadError;
            if (!data) throw new Error('No file was returned.');

            const objectUrl = URL.createObjectURL(data);
            const link = document.createElement('a');

            link.href = objectUrl;
            link.download = attachment.name;

            document.body.appendChild(link);
            link.click();
            link.remove();

            window.setTimeout(
                () => URL.revokeObjectURL(objectUrl),
                1000
            );
        } catch (downloadError) {
            setDownloadErrors(current => ({
                ...current,
                [attachment.path]:
                    downloadError.message ||
                    'Could not download this document.',
            }));
        } finally {
            setDownloadingPath('');
        }
    }

    const isFinal =
        application?.status === 'Approved' ||
        application?.status === 'Rejected';

    const hasTeacher = Boolean(application?.assigned_to);

    const statusClass = (application?.status || 'pending')
        .toLowerCase()
        .replace(/\s+/g, '-');

    const initials = studentName
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(part => part[0].toUpperCase())
        .join('') || 'S';

    const timeline = application ? [
        {
            label: 'Application Submitted',
            state: 'complete',
            detail: `Submitted ${formatDate(application.created_at)}`,
        },
        {
            label: 'Assigned to Teacher',
            state: hasTeacher ? 'complete' : 'pending',
            detail: hasTeacher
                ? 'Your application has been assigned to a teacher.'
                : 'Waiting for a teacher to be assigned.',
        },
        {
            label: 'Under Review',
            state: isFinal ? 'complete' : hasTeacher ? 'current' : 'pending',
            detail: isFinal
                ? 'The review process has been completed.'
                : hasTeacher
                    ? 'Your assigned teacher is reviewing this application.'
                    : 'Begins after a teacher is assigned.',
        },
        {
            label: 'Final Decision',
            state: isFinal ? 'complete' : 'pending',
            detail: isFinal
                ? `${application.status}${application.updated_at
                    ? ` · ${formatDate(application.updated_at)}`
                        : ''}`
                : 'Waiting for the teacher’s decision.',
        },
    ] : [];

    return (
        <div className="student-dashboard detail-page">
            <aside className="student-sidebar">
                <div className="student-brand">
                    <div className="student-brand-logo">
                        <img
                            className="student-portal-logo"
                            src={uetLogo}
                            alt="UET Lahore"
                        />
                    </div>
                    <div className="student-brand-text">
                        <h2>UET Lahore</h2>
                        <span>Student Portal</span>
                    </div>
                </div>

                <nav className="student-navigation">
                    <Link to="/sdashboard">
                        <span className="student-nav-icon">⌂</span>
                        <span>Dashboard</span>
                    </Link>

                    <Link to="/my-applications" className="active">
                        <span className="student-nav-icon">▤</span>
                        <span>My Applications</span>
                    </Link>

                    <Link to="/new-application">
                        <span className="student-nav-icon">＋</span>
                        <span>New Application</span>
                    </Link>
                </nav>

                <div className="student-sidebar-bottom">
                    <div className="student-sidebar-help">
                        <span className="student-help-icon">✦</span>
                        <div>
                            <strong>Stay on track</strong>
                            <p>Keep an eye on your application updates.</p>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="student-logout-button"
                        onClick={async () => {
                            const { error: signOutError } =
                                await supabase.auth.signOut({
                                    scope: 'local',
                                });

                            if (signOutError) {
                                setError('Could not log out. Please try again.');
                                return;
                            }

                            navigate('/student', { replace: true });
                        }}
                    >
                        <span className="student-nav-icon">↪</span>
                        Logout
                    </button>

                    <div className="student-sidebar-footer">
                        <span>University of Engineering</span>
                        <span>& Technology, Lahore</span>
                    </div>
                </div>
            </aside>

            <main className="student-main">
                <header className="student-topbar">
                    <div className="student-breadcrumb">
                        <span>Student Portal</span>
                        <span className="breadcrumb-divider">/</span>
                        <Link to="/my-applications">My Applications</Link>
                        <span className="breadcrumb-divider">/</span>
                        <strong>Details</strong>
                    </div>

                    <div className="student-header-actions">
                        <div className="student-notification-wrapper">
                            <NotificationBell role="student" />
                        </div>

                        <div className="student-profile">
                            <div className="student-avatar">{initials}</div>
                            <div className="student-profile-info">
                                <strong>{studentName || 'Student'}</strong>
                                <span>Student Account</span>
                            </div>
                        </div>
                    </div>
                </header>

                <div className="detail-content">
                    <div className="detail-page-heading">
                        <div>
                            <span className="student-section-eyebrow">
                                STUDENT SERVICES
                            </span>
                            <h1>Application Details</h1>
                            <p>
                                Review your submitted application and teacher response.
                            </p>
                        </div>

                        <Link
                            to="/my-applications"
                            className="detail-back-button"
                        >
                            ← Back to applications
                        </Link>
                    </div>

                    {loading ? (
                        <div className="detail-state-card">
                            <span className="detail-loader" />
                            <p>Loading your application...</p>
                        </div>
                    ) : error ? (
                        <div className="detail-state-card detail-error" role="alert">
                            <strong>Unable to load application</strong>
                            <p>{error}</p>
                            <Link to="/my-applications">
                                Return to My Applications
                            </Link>
                        </div>
                    ) : application && (
                        <>
                            <section className="detail-summary-card">
                                <div className="detail-summary-heading">
                                    <div>
                                        <span className="detail-card-eyebrow">
                                            APPLICATION SUMMARY
                                        </span>
                                        <h2>
                                            {application.subject ||
                                                application.application_type}
                                        </h2>
                                        <p>{application.application_type}</p>
                                    </div>

                                    <span className={`detail-status-badge ${statusClass}`}>
                                        <span />
                                        {application.status || 'Pending'}
                                    </span>
                                </div>

                                <div className="detail-summary-meta">
                                    <div>
                                        <span>Application ID</span>
                                        <strong>#{application.id}</strong>
                                    </div>
                                    <div>
                                        <span>Submitted on</span>
                                        <strong>{formatDate(application.created_at)}</strong>
                                    </div>
                                    <div>
                                        <span>Application type</span>
                                        <strong>{application.application_type}</strong>
                                    </div>
                                    <div>
                                        <span>Assigned teacher</span>
                                        <strong>
                                            {application.assigned_to
                                                ? assignedTeacherName || 'Teacher details unavailable'
                                                : 'Head of department'}
                                        </strong>
                                    </div>
                                </div>
                            </section>

                            <section className="detail-panel">
                                <div className="detail-panel-heading">
                                    <span className="detail-panel-icon">▤</span>
                                    <div>
                                        <h3>Application Description</h3>
                                        <p>Details provided with your submission</p>
                                    </div>
                                </div>
                                <p className="detail-description-text">
                                    {application.content || 'No description provided.'}
                                </p>
                            </section>

                            <section className="detail-panel">
                                <div className="detail-panel-heading">
                                    <span className="detail-panel-icon">◷</span>
                                    <div>
                                        <h3>Application Progress</h3>
                                        <p>Follow the progress of your application</p>
                                    </div>
                                </div>

                                <ol className="detail-timeline">
                                    {timeline.map((stage, index) => (
                                        <li
                                            key={stage.label}
                                            className={`detail-timeline-item ${stage.state}`}
                                        >
                                            <div className="detail-timeline-marker">
                                                {stage.state === 'complete'
                                                    ? '✓'
                                                    : index + 1}
                                            </div>
                                            <div className="detail-timeline-content">
                                                <h4>{stage.label}</h4>
                                                <p>{stage.detail}</p>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            </section>

                            <section className="detail-panel">
                                <div className="detail-panel-heading">
                                    <span className="detail-panel-icon">⌕</span>
                                    <div>
                                        <h3>Supporting Documents</h3>
                                        <p>Files attached to your application</p>
                                    </div>
                                </div>

                                {attachmentsLoading ? (
                                    <p className="detail-muted">Loading documents...</p>
                                ) : attachmentsError ? (
                                    <p className="detail-inline-error" role="alert">
                                        {attachmentsError}
                                    </p>
                                ) : attachments.length === 0 ? (
                                    <div className="detail-empty">
                                        <span>▤</span>
                                        <p>No documents attached to this application.</p>
                                    </div>
                                ) : (
                                    <ul className="detail-attachment-list">
                                        {attachments.map(attachment => (
                                            <li key={attachment.path}>
                                                <div className="detail-file-icon">PDF</div>
                                                <div className="detail-file-info">
                                                    <strong>{attachment.name}</strong>
                                                    <span>{formatFileSize(attachment.size)}</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => downloadAttachment(attachment)}
                                                    disabled={Boolean(downloadingPath)}
                                                >
                                                    {downloadingPath === attachment.path
                                                        ? 'Downloading...'
                                                        : 'Download ↓'}
                                                </button>
                                                {downloadErrors[attachment.path] && (
                                                    <p className="detail-inline-error" role="alert">
                                                        {downloadErrors[attachment.path]}
                                                    </p>
                                                )}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            <section className="detail-panel">
                                <div className="detail-panel-heading">
                                    <span className="detail-panel-icon">✉</span>
                                    <div>
                                        <h3>Teacher Response</h3>
                                        <p>Feedback and decisions from your teacher</p>
                                    </div>
                                </div>

                                {comments.length === 0 && !isFinal ? (
                                    <div className="detail-empty">
                                        <span>✉</span>
                                        <p>
                                            No teacher response yet. Your application
                                            is awaiting review.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="detail-response-list">
                                        {(comments.length ? comments : [null]).map((item, index) => (
                                            <article
                                                className="detail-response-item"
                                                key={item?.id ?? `decision-${application.id}-${index}`}
                                            >
                                                <div className="detail-response-meta">
                                                    <div>
                                                        <span>Decision</span>
                                                        <strong>{application.status || 'Pending'}</strong>
                                                    </div>
                                                    <div>
                                                        <span>{item?.created_at ? 'Response date' : isFinal ? 'Decision date' : 'Response date'}</span>
                                                        <strong>
                                                            {item?.created_at
                                                                ? formatDate(item.created_at)
                                                                : isFinal && application.updated_at
                                                                    ? formatDate(application.updated_at)
                                                                    : '—'}
                                                        </strong>
                                                    </div>
                                                </div>

                                                {item?.comment?.trim() && <>
                                                    <h4>Message</h4>
                                                    <p>{item.comment.trim()}</p>
                                                </>}
                                            </article>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </>
                    )}

                    <footer className="student-page-footer">
                        <span>© University of Engineering & Technology, Lahore</span>
                        <span>Student Application Tracker</span>
                    </footer>
                </div>
            </main>
        </div>
    );
}

export default StudentApplicationDetail;
