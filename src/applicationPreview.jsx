
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import './applicationPreview.css';

function fileExtension(filename) {
    return filename.split('.').pop()?.toLowerCase() || '';
}

function sanitizeFilename(filename) {
    return filename
        .normalize('NFKC')
        .replace(/[\\/]/g, '_')
        .replace(/[^A-Za-z0-9._-]+/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 160) || 'attachment';
}

function formatFileSize(size) {
    return size < 1024 * 1024
        ? `${(size / 1024).toFixed(0)} KB`
        : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

// Convert the form's urgency values into values accepted by Supabase.
function getDatabaseUrgency(value) {
    const urgencyMap = {
        Low: 'Low Urgency',
        Normal: 'Moderately Urgent',
        High: 'Urgent',
    };

    return urgencyMap[value] || 'Moderately Urgent';
}

function ApplicationPreview() {
    const location = useLocation();
    const navigate = useNavigate();

    const draft = location.state;

    const letterDate = new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
    });

    const [subject, setSubject] = useState(draft?.subject || '');
    const [description, setDescription] = useState(draft?.description || '');

    const [urgency, setUrgency] = useState(
        ['Low', 'Normal', 'High'].includes(draft?.urgency)
            ? draft.urgency
            : 'Normal'
    );

    const [attachments, setAttachments] = useState(
        draft?.attachments || []
    );

    const [applicationId, setApplicationId] = useState(null);
    const [uploadedIds, setUploadedIds] = useState([]);
    const [loading, setLoading] = useState(false);
    const submissionInProgressRef = useRef(false);
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState(false);

    const hasDatePlaceholder =
        /\[(?:add|enter|insert)[^\]]*(?:date|time)[^\]]*\]/i.test(description);

    if (!draft) {
        return (
            <main className="preview-page">
                <section className="preview-card">
                    <h1>Draft not found</h1>
                    <p>Please create your application again.</p>
                    <Link to="/new-application">
                        Create Application
                    </Link>
                </section>
            </main>
        );
    }

    function addDocuments(event) {
        const selected = Array.from(event.target.files || []);
        const accepted = [];
        const errors = [];

        let remaining = 5 - attachments.length;

        for (const file of selected) {
            const extension = fileExtension(file.name);

            if (!['pdf', 'jpg', 'jpeg', 'png', 'docx'].includes(extension)) {
                errors.push(`${file.name}: unsupported format.`);
            } else if (file.size > 10 * 1024 * 1024) {
                errors.push(`${file.name}: exceeds 10 MB.`);
            } else if (remaining <= 0) {
                errors.push('Maximum 5 documents allowed.');
            } else {
                accepted.push({
                    id: globalThis.crypto?.randomUUID?.() ||
                        `${Date.now()}-${Math.random()}`,
                    file,
                });

                remaining -= 1;
            }
        }

        setAttachments(current => [...current, ...accepted]);
        setError(errors.join(' '));
        event.target.value = '';
    }

    function removeDocument(id) {
        if (applicationId) return;

        setAttachments(current =>
            current.filter(item => item.id !== id)
        );
    }

    async function uploadDocuments(targetId) {
        const pending = attachments.filter(
            item => !uploadedIds.includes(item.id)
        );

        for (let index = 0; index < pending.length; index += 1) {
            const item = pending[index];
            const extension = fileExtension(item.file.name);
            const safeName = sanitizeFilename(item.file.name);

            const objectPath =
                `${targetId}/${item.id}/${safeName}`;

            setProgress(
                `Uploading document ${index + 1} of ${pending.length}: ${item.file.name}`
            );

            const mimeTypes = {
                pdf: 'application/pdf',
                jpg: 'image/jpeg',
                jpeg: 'image/jpeg',
                png: 'image/png',
                docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            };

            const { error: uploadError } = await supabase.storage
                .from('application-attachments')
                .upload(objectPath, item.file, {
                    contentType: mimeTypes[extension],
                    upsert: false,
                });

            if (uploadError) {
                // Check whether the upload succeeded despite a network error.
                const { data: existing, error: listError } =
                    await supabase.storage
                        .from('application-attachments')
                        .list(`${targetId}/${item.id}`, {
                            search: safeName,
                        });

                if (
                    listError ||
                    !existing?.some(file => file.name === safeName)
                ) {
                    throw new Error(
                        `Could not upload ${item.file.name}: ${uploadError.message}`
                    );
                }
            }

            setUploadedIds(current => [...current, item.id]);
        }

        setProgress('');
    }

    async function handleSubmit(event) {
        event.preventDefault();

        // State updates render asynchronously. This ref closes the brief gap
        // where two rapid submit events could both insert an application.
        if (submissionInProgressRef.current) return;

        setError('');

        if (!subject.trim() || !description.trim()) {
            setError(
                'Subject and application description are required.'
            );
            return;
        }

        if (description.trim().length < 10) {
            setError(
                'Please provide a more detailed application.'
            );
            return;
        }

        submissionInProgressRef.current = true;
        setLoading(true);

        try {
            let targetId = applicationId;

            // Create the application only once.
            if (!targetId) {
                const {
                    data: authData,
                    error: authError,
                } = await supabase.auth.getUser();

                if (authError || !authData.user) {
                    navigate('/student', { replace: true });
                    return;
                }

                const { data: application, error: insertError } =
                    await supabase
                        .from('applications')
                        .insert({
                            student_id: authData.user.id,
                            application_type: draft.applicationType,
                            subject: subject.trim(),

                            // Your database column is "content",
                            // not "description".
                            content: description.trim(),

                            // Convert UI urgency into database values.
                            urgency: getDatabaseUrgency(urgency),

                            // Your database column is "assigned_to",
                            // not "teacher_id".
                            assigned_to: draft.teacherId || null,

                            status: 'Pending',
                        })
                        .select('id')
                        .single();

                if (insertError) {
                    throw insertError;
                }

                if (!application?.id) {
                    throw new Error(
                        'Application ID could not be confirmed.'
                    );
                }

                targetId = application.id;
                setApplicationId(targetId);
            }

            // Upload attachments after the application is created.
            await uploadDocuments(targetId);

            setSuccess(true);

            window.setTimeout(() => {
                navigate('/my-applications', { replace: true });
            }, 1500);

        } catch (err) {
            console.error('Application submission error:', err);

            setError(
                err.message ||
                'Could not submit the application. Please try again.'
            );
        } finally {
            submissionInProgressRef.current = false;
            setLoading(false);
        }
    }

    if (success) {
        return (
            <main className="preview-page">
                <section className="preview-card preview-success">
                    <div className="preview-success-icon">✓</div>
                    <h1>Application Submitted!</h1>
                    <p>Your application has been submitted successfully.</p>
                    <p>Taking you to My Applications...</p>
                </section>
            </main>
        );
    }

    return (
        <main className="preview-page">
            <section className="preview-card">
                <Link
                    className="preview-back"
                    to="/new-application"
                    state={draft}
                >
                    ← Back to New Application
                </Link>

                <p className="preview-eyebrow">STUDENT PORTAL</p>

                <h1>Review Your Application</h1>

                <p className="preview-intro">
                    Your AI-generated application is ready. Review and edit
                    everything before submitting.
                </p>

                <form onSubmit={handleSubmit}>
                    <div className="preview-document">
                        <p className="preview-document-label">
                            APPLICATION DRAFT
                        </p>

                        <p><strong>To,</strong></p>
                        <p>The Head of Department,</p>
                        <p>{draft.department || 'Department'} Department,</p>
                        <p>
                            University of Engineering and Technology, Lahore.
                        </p>

                        <p className="preview-letter-date">
                            <strong>Date:</strong> {letterDate}
                        </p>

                        <label htmlFor="preview-subject">
                            Subject
                        </label>

                        <input
                            id="preview-subject"
                            value={subject}
                            onChange={e => setSubject(e.target.value)}
                            maxLength={160}
                            required
                            disabled={Boolean(applicationId) || loading}
                        />

                        <label htmlFor="preview-description">
                            Application Description
                        </label>

                        <textarea
                            id="preview-description"
                            value={description}
                            onChange={e => setDescription(e.target.value)}
                            rows={12}
                            maxLength={3000}
                            required
                            disabled={Boolean(applicationId) || loading}
                        />

                        {hasDatePlaceholder && (
                            <p
                                className="preview-date-reminder"
                                role="note"
                            >
                                Missing date:{' '}
                                <strong>
                                    {description.match(
                                        /\[(?:add|enter|insert)[^\]]*(?:date|time)[^\]]*\]/i
                                    )?.[0] || '[Add date(s)]'}
                                </strong>
                                . Replace this placeholder with the correct
                                date or date range before submitting.
                            </p>
                        )}

                        <p>Yours sincerely,</p>
                        <p>{draft.studentName || 'Student name'}</p>
                        <p>{draft.studentNumber || 'Student roll number'}</p>
                        <p>{draft.studentEmail || 'Student email'}</p>
                    </div>

                    <section className="preview-section">
                        <h2>Application Information</h2>

                        <div className="preview-information">
                            <div>
                                <span>Application Type</span>
                                <strong>{draft.applicationType}</strong>
                            </div>

                            <div>
                                <span>Department</span>
                                <strong>
                                    {draft.department || 'Not provided'}
                                </strong>
                            </div>

                            <div>
                                <span>Selected Teacher</span>
                                <strong>
                                    {draft.teacherName || 'Not assigned'}
                                </strong>
                            </div>
                        </div>

                        <label htmlFor="preview-urgency">
                            Urgency
                        </label>

                        <select
                            id="preview-urgency"
                            value={urgency}
                            onChange={e => setUrgency(e.target.value)}
                            disabled={Boolean(applicationId) || loading}
                        >
                            <option value="Low">Low</option>
                            <option value="Normal">Normal</option>
                            <option value="High">High</option>
                        </select>

                        <small>
                            AI suggested an urgency level. You can change it
                            before submission.
                        </small>
                    </section>

                    <section className="preview-section">
                        <h2>Supporting Documents</h2>

                        <p>
                            Review your attachments or add more documents.
                        </p>

                        <label htmlFor="preview-files">
                            Add Documents
                        </label>

                        <input
                            id="preview-files"
                            type="file"
                            multiple
                            accept=".pdf,.jpg,.jpeg,.png,.docx"
                            onChange={addDocuments}
                            disabled={Boolean(applicationId) || loading}
                        />

                        {attachments.length > 0 ? (
                            <ul className="preview-file-list">
                                {attachments.map(item => (
                                    <li key={item.id}>
                                        <span>
                                            <strong>{item.file.name}</strong>
                                            <small>
                                                {formatFileSize(item.file.size)}
                                                {uploadedIds.includes(item.id)
                                                    ? ' · Uploaded'
                                                    : ''}
                                            </small>
                                        </span>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                removeDocument(item.id)
                                            }
                                            disabled={
                                                Boolean(applicationId) || loading
                                            }
                                        >
                                            Remove
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p>No documents attached.</p>
                        )}
                    </section>

                    {progress && (
                        <p
                            className="preview-progress"
                            role="status"
                        >
                            {progress}
                        </p>
                    )}

                    {error && (
                        <p className="preview-error" role="alert">
                            {error}
                        </p>
                    )}

                    <div className="preview-actions">
                        <Link
                            to="/new-application"
                            state={draft}
                            className="preview-edit-button"
                        >
                            Back to Edit
                        </Link>

                        <button
                            type="submit"
                            className="preview-submit-button"
                            disabled={loading}
                        >
                            {loading
                                ? applicationId
                                    ? 'Uploading Documents...'
                                    : 'Submitting...'
                                : applicationId
                                    ? 'Retry Failed Uploads'
                                    : 'Submit Application'}
                        </button>
                    </div>
                </form>
            </section>
        </main>
    );
}

export default ApplicationPreview;
