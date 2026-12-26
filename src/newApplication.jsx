
// import { useEffect, useState } from 'react';
// import { Link, useLocation, useNavigate } from 'react-router-dom';
// import { supabase } from './lib/supabaseClient.js';
// import './newApplication.css';

// const MAX_ATTACHMENTS = 5;
// const MAX_FILE_SIZE = 10 * 1024 * 1024;
// const MAX_EXPLANATION_LENGTH = 1500;
// const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
// const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'docx'];

// function createId() {
//     return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
// }

// function fileExtension(fileName) {
//     return fileName.split('.').pop()?.toLowerCase() || '';
// }

// function formatFileSize(bytes) {
//     if (bytes < 1024 * 1024) {
//         return `${(bytes / 1024).toFixed(1)} KB`;
//     }

//     return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
// }

// async function testAuthentication() {
//     const { data, error } = await supabase.auth.getSession();

//     if (error || !data.session) {
//         console.error('FRONTEND SESSION ERROR:', error);
//         alert('No active session. Please log in.');
//         return;
//     }

//     console.log('Frontend user:', data.session.user.id);

//     const response = await fetch(
//         'http://localhost:5000/api/test-auth',
//         {
//             headers: {
//                 Authorization: `Bearer ${data.session.access_token}`,
//             },
//         }
//     );

//     const result = await response.json();

//     console.log('Backend authentication result:', result);
//     alert(JSON.stringify(result));
// }

// function NewApplication() {
//     const navigate = useNavigate();
//     const location = useLocation();

//     const previousDraft = location.state || {};

//     const [applicationType, setApplicationType] = useState(
//         previousDraft.applicationType || ''
//     );

//     const [issueExplanation, setIssueExplanation] = useState(
//         previousDraft.issueExplanation || ''
//     );

//     const [teacherId, setTeacherId] = useState(
//         previousDraft.teacherId || ''
//     );

//     const [teachers, setTeachers] = useState([]);
//     const [attachments, setAttachments] = useState(
//         previousDraft.attachments || []
//     );

//     const [loadingTeachers, setLoadingTeachers] = useState(true);
//     const [generating, setGenerating] = useState(false);

//     const [error, setError] = useState('');
//     const [generationError, setGenerationError] = useState('');
//     const [attachmentError, setAttachmentError] = useState('');

//     // AI-generated draft and review information.
//     const [generatedDraft, setGeneratedDraft] = useState(null);

//     useEffect(() => {
//         let active = true;

//         async function loadTeachers() {
//             try {
//                 const {
//                     data: { session },
//                     error: sessionError,
//                 } = await supabase.auth.getSession();

//                 if (sessionError || !session) {
//                     if (active) navigate('/student', { replace: true });
//                     return;
//                 }

//                 const { data, error: teacherError } = await supabase
//                     .from('teachers')
//                     .select('id, full_name')
//                     .order('full_name');

//                 if (teacherError) {
//                     console.error('Teacher loading error:', teacherError);
//                     return;
//                 }

//                 if (active) setTeachers(data || []);
//             } catch (err) {
//                 console.error('Loading error:', err);
//             } finally {
//                 if (active) setLoadingTeachers(false);
//             }
//         }

//         loadTeachers();

//         return () => {
//             active = false;
//         };
//     }, [navigate]);

//     function handleAttachmentChange(event) {
//         const selectedFiles = Array.from(event.target.files || []);

//         setAttachmentError('');

//         const newAttachments = [...attachments];

//         for (const file of selectedFiles) {
//             if (newAttachments.length >= MAX_ATTACHMENTS) {
//                 setAttachmentError(
//                     `You can upload a maximum of ${MAX_ATTACHMENTS} files.`
//                 );
//                 break;
//             }

//             if (file.size > MAX_FILE_SIZE) {
//                 setAttachmentError(
//                     `${file.name} exceeds the 10 MB file size limit.`
//                 );
//                 continue;
//             }

//             const extension = fileExtension(file.name);

//             if (!ALLOWED_EXTENSIONS.includes(extension)) {
//                 setAttachmentError(
//                     `${file.name} has an unsupported format.`
//                 );
//                 continue;
//             }

//             newAttachments.push({
//                 id: createId(),
//                 file,
//             });
//         }

//         setAttachments(newAttachments);
//         event.target.value = '';
//     }

//     function removeAttachment(id) {
//         setAttachments(previous =>
//             previous.filter(item => item.id !== id)
//         );
//     }

//     async function generateDraft(event) {
//         event.preventDefault();

//         setError('');
//         setGenerationError('');
//         setGeneratedDraft(null);

//         if (!applicationType) {
//             setError('Please select an application type.');
//             return;
//         }

//         if (issueExplanation.trim().length < 10) {
//             setError(
//                 'Please provide at least 10 characters explaining your issue.'
//             );
//             return;
//         }

//         if (issueExplanation.length > MAX_EXPLANATION_LENGTH) {
//             setError('Your explanation exceeds the 1500 character limit.');
//             return;
//         }

//         setGenerating(true);

//         try {
//             let {
//                 data: { session },
//                 error: sessionError,
//             } = await supabase.auth.getSession();

//             if (sessionError) throw sessionError;

//             if (!session?.access_token) {
//                 const {
//                     data: refreshedData,
//                     error: refreshError,
//                 } = await supabase.auth.refreshSession();

//                 if (refreshError || !refreshedData.session) {
//                     throw new Error(
//                         'Your session has expired. Please sign in again.'
//                     );
//                 }

//                 session = refreshedData.session;
//             }
//             const authTest = await fetch(
//                 `${import.meta.env.VITE_SUPABASE_URL}/auth/v1/user`,
//                 {
//                     headers: {
//                         apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
//                         Authorization: `Bearer ${accessToken}`,
//                     },
//                 }
//             );

//             const authResult = await authTest.json();

//             console.log('DIRECT SUPABASE AUTH TEST:', {
//                 status: authTest.status,
//                 success: authTest.ok,
//                 userId: authResult.id,
//                 error: authResult.msg || authResult.message,
//             });

//             const response = await fetch(
//                 `${API_BASE_URL}/api/generate-application`,
//                 {
//                     method: 'POST',
//                     headers: {
//                         'Content-Type': 'application/json',
//                         Authorization: `Bearer ${session.access_token}`,
//                     },
//                     body: JSON.stringify({
//                         application_type: applicationType,
//                         explanation: issueExplanation.trim(),
//                     }),
//                 }
//             );

//             const result = await response.json().catch(() => ({}));

//             if (!response.ok) {
//                 throw new Error(
//                     result.error || 'Unable to generate your application.'
//                 );
//             }

//             if (!result.subject || !result.description) {
//                 throw new Error(
//                     'The AI returned an incomplete application draft.'
//                 );
//             }

//             setGeneratedDraft({
//                 subject: result.subject,
//                 description: result.description,
//                 urgency: ['Low', 'Normal', 'High'].includes(result.urgency)
//                     ? result.urgency
//                     : 'Normal',
//                 mistakes: Array.isArray(result.mistakes)
//                     ? result.mistakes
//                     : [],
//                 suggestions: Array.isArray(result.suggestions)
//                     ? result.suggestions
//                     : [],
//                 missing_information: Array.isArray(result.missing_information)
//                     ? result.missing_information
//                     : [],
//             });

//         } catch (err) {
//             console.error('Application generation error:', err);

//             setGenerationError(
//                 err.message || 'Something went wrong. Please try again.'
//             );
//         } finally {
//             setGenerating(false);
//         }
//     }

//     function continueToPreview() {
//         if (!generatedDraft) return;

//         if (!generatedDraft.subject.trim()) {
//             setGenerationError('Please enter an application subject.');
//             return;
//         }

//         if (!generatedDraft.description.trim()) {
//             setGenerationError('Please enter your application description.');
//             return;
//         }

//         const selectedTeacher = teachers.find(
//             teacher => teacher.id === teacherId
//         );

//         navigate('/application-preview', {
//             state: {
//                 applicationType,
//                 issueExplanation,
//                 subject: generatedDraft.subject.trim(),
//                 description: generatedDraft.description.trim(),
//                 urgency: generatedDraft.urgency,
//                 teacherId: teacherId || null,
//                 teacherName: selectedTeacher?.full_name || 'Not assigned',
//                 attachments,
//             },
//         });
//     }

//     return (
//         <div className="application-page">
//             <div className="application-card">

//                 <Link to="/sdashboard" className="application-back">
//                     ← Back to Dashboard
//                 </Link>

//                 <div className="application-heading">
//                     <span className="application-eyebrow">
//                         STUDENT PORTAL
//                     </span>

//                     <h1>New Application</h1>

//                     <p>
//                         Explain your issue. Our AI assistant will check
//                         your writing and prepare a formal application.
//                     </p>
//                 </div>

//                 <form
//                     className="application-form"
//                     onSubmit={generateDraft}
//                 >
//                     <div className="application-field">
//                         <label htmlFor="applicationType">
//                             Application Type *
//                         </label>

//                         <select
//                             id="applicationType"
//                             value={applicationType}
//                             onChange={e => {
//                                 setApplicationType(e.target.value);
//                                 setGeneratedDraft(null);
//                             }}
//                             required
//                         >
//                             <option value="">Select application type</option>
//                             <option value="Leave Application">Leave Application</option>
//                             <option value="Fee Concession">Fee Concession</option>
//                             <option value="Course Withdrawal">Course Withdrawal</option>
//                             <option value="Attendance Issue">Attendance Issue</option>
//                             <option value="Academic Issue">Academic Issue</option>
//                             <option value="Other">Other</option>
//                         </select>
//                     </div>

//                     <div className="application-field">
//                         <label htmlFor="teacher">
//                             Assign to Teacher{' '}
//                             <span className="optional-label">(Optional)</span>
//                         </label>

//                         <select
//                             id="teacher"
//                             value={teacherId}
//                             onChange={e => setTeacherId(e.target.value)}
//                             disabled={loadingTeachers}
//                         >
//                             <option value="">
//                                 {loadingTeachers
//                                     ? 'Loading teachers...'
//                                     : 'No teacher selected'}
//                             </option>

//                             {teachers.map(teacher => (
//                                 <option key={teacher.id} value={teacher.id}>
//                                     {teacher.full_name}
//                                 </option>
//                             ))}
//                         </select>

//                         <small className="application-field-hint">
//                             You can submit without selecting a teacher.
//                         </small>
//                     </div>

//                     <div className="application-field">
//                         <label htmlFor="explanation">
//                             Explain Your Issue *
//                         </label>

//                         <textarea
//                             id="explanation"
//                             value={issueExplanation}
//                             onChange={e => {
//                                 setIssueExplanation(
//                                     e.target.value.slice(
//                                         0,
//                                         MAX_EXPLANATION_LENGTH
//                                     )
//                                 );
//                                 setGeneratedDraft(null);
//                             }}
//                             placeholder="Explain your situation in your own words. Include relevant dates and details if applicable..."
//                             rows={7}
//                             required
//                         />

//                         <div className="application-character-count">
//                             {issueExplanation.length}/{MAX_EXPLANATION_LENGTH}
//                             {' '}characters
//                         </div>
//                     </div>

//                     <div className="application-field">
//                         <label htmlFor="attachments">
//                             Supporting Documents
//                         </label>

//                         <div className="application-upload-area">
//                             <input
//                                 id="attachments"
//                                 type="file"
//                                 multiple
//                                 accept=".pdf,.jpg,.jpeg,.png,.docx"
//                                 onChange={handleAttachmentChange}
//                                 disabled={attachments.length >= MAX_ATTACHMENTS}
//                             />

//                             <p>Upload PDF, JPG, PNG, or DOCX files.</p>

//                             <small>
//                                 Maximum 5 files, 10 MB per file.
//                             </small>
//                         </div>

//                         {attachmentError && (
//                             <p className="application-error">
//                                 {attachmentError}
//                             </p>
//                         )}

//                         {attachments.length > 0 && (
//                             <div className="application-attachment-list">
//                                 {attachments.map(item => (
//                                     <div
//                                         className="application-file-info"
//                                         key={item.id}
//                                     >
//                                         <span>
//                                             {item.file.name}
//                                             {' '}({formatFileSize(item.file.size)})
//                                         </span>

//                                         <button
//                                             type="button"
//                                             onClick={() => removeAttachment(item.id)}
//                                         >
//                                             Remove
//                                         </button>
//                                     </div>
//                                 ))}
//                             </div>
//                         )}
//                     </div>

//                     <div className="application-ai-info">
//                         <div className="application-ai-icon">AI</div>

//                         <div>
//                             <strong>AI Writing and Mistake Checker</strong>
//                             <p>
//                                 Qwen3:4B will check your grammar, identify
//                                 missing information, generate a subject,
//                                 write your application, and determine its
//                                 urgency.
//                             </p>
//                         </div>
//                     </div>

//                     {error && (
//                         <div className="application-error" role="alert">
//                             {error}
//                         </div>
//                     )}

//                     {generationError && (
//                         <div className="application-error" role="alert">
//                             {generationError}
//                         </div>
//                     )}

//                     <button
//                         type="submit"
//                         className="application-generate"
//                         disabled={generating}
//                     >
//                         {generating
//                             ? 'Checking and Generating...'
//                             : 'Check Mistakes & Generate Draft →'}
//                     </button>
//                 </form>

//                 <button type="button" onClick={testAuthentication}>
//                     Test Supabase Authentication
//                 </button>

//                 {/* AI REVIEW SECTION */}
//                 {generatedDraft && (
//                     <section className="ai-review-section">
//                         <div className="ai-review-heading">
//                             <span className="application-eyebrow">
//                                 AI REVIEW COMPLETE
//                             </span>
//                             <h2>Review Your Application</h2>
//                             <p>
//                                 Read the feedback below, then review and
//                                 edit the generated application.
//                             </p>
//                         </div>

//                         <div className="ai-review-card">
//                             <h3>Writing Mistakes</h3>

//                             {generatedDraft.mistakes.length > 0 ? (
//                                 <ul>
//                                     {generatedDraft.mistakes.map((item, index) => (
//                                         <li key={index}>{item}</li>
//                                     ))}
//                                 </ul>
//                             ) : (
//                                 <p>No major writing mistakes were identified.</p>
//                             )}
//                         </div>

//                         <div className="ai-review-card">
//                             <h3>Suggestions for Improvement</h3>

//                             {generatedDraft.suggestions.length > 0 ? (
//                                 <ul>
//                                     {generatedDraft.suggestions.map((item, index) => (
//                                         <li key={index}>{item}</li>
//                                     ))}
//                                 </ul>
//                             ) : (
//                                 <p>No additional suggestions.</p>
//                             )}
//                         </div>

//                         <div className="ai-review-card">
//                             <h3>Information You May Need to Add</h3>

//                             {generatedDraft.missing_information.length > 0 ? (
//                                 <ul>
//                                     {generatedDraft.missing_information.map((item, index) => (
//                                         <li key={index}>{item}</li>
//                                     ))}
//                                 </ul>
//                             ) : (
//                                 <p>No obvious missing information was identified.</p>
//                             )}
//                         </div>

//                         <div className="ai-review-card ai-generated-draft">
//                             <h3>Your Generated Application</h3>

//                             <div className="application-field">
//                                 <label htmlFor="generated-subject">
//                                     Application Subject
//                                 </label>

//                                 <input
//                                     id="generated-subject"
//                                     type="text"
//                                     maxLength={160}
//                                     value={generatedDraft.subject}
//                                     onChange={e =>
//                                         setGeneratedDraft(previous => ({
//                                             ...previous,
//                                             subject: e.target.value,
//                                         }))
//                                     }
//                                 />
//                             </div>

//                             <div className="application-field">
//                                 <label htmlFor="generated-description">
//                                     Application Description
//                                 </label>

//                                 <textarea
//                                     id="generated-description"
//                                     rows={10}
//                                     maxLength={3000}
//                                     value={generatedDraft.description}
//                                     onChange={e =>
//                                         setGeneratedDraft(previous => ({
//                                             ...previous,
//                                             description: e.target.value,
//                                         }))
//                                     }
//                                 />
//                             </div>

//                             <div className="application-field">
//                                 <label htmlFor="generated-urgency">
//                                     AI-Determined Urgency
//                                 </label>

//                                 <select
//                                     id="generated-urgency"
//                                     value={generatedDraft.urgency}
//                                     onChange={e =>
//                                         setGeneratedDraft(previous => ({
//                                             ...previous,
//                                             urgency: e.target.value,
//                                         }))
//                                     }
//                                 >
//                                     <option value="Low">Low</option>
//                                     <option value="Normal">Normal</option>
//                                     <option value="High">High</option>
//                                 </select>

//                                 <small className="application-field-hint">
//                                     AI suggests an urgency level. You can
//                                     change it before continuing.
//                                 </small>
//                             </div>
//                         </div>

//                         <div className="ai-review-actions">
//                             <button
//                                 type="button"
//                                 className="application-generate"
//                                 onClick={continueToPreview}
//                             >
//                                 Continue to Final Preview →
//                             </button>

//                             <button
//                                 type="button"
//                                 className="ai-edit-again"
//                                 onClick={() => {
//                                     setGeneratedDraft(null);
//                                     setGenerationError('');
//                                 }}
//                             >
//                                 Edit Original Explanation
//                             </button>
//                         </div>
//                     </section>
//                 )}
//             </div>
//         </div>
//     );
// }

// export default NewApplication;



import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { supabase } from './lib/supabaseClient.js';
import './newApplication.css';

const MAX_ATTACHMENTS = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_EXPLANATION_LENGTH = 1500;
const API_BASE_URL = (
    import.meta.env.VITE_API_BASE_URL || ''
).replace(/\/+$/, '');

const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'docx'];

function createId() {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function fileExtension(fileName) {
    return fileName.split('.').pop()?.toLowerCase() || '';
}

function formatFileSize(bytes) {
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ensureApplicationParagraphs(text) {
    const paragraphs = text.trim().split(/\n\s*\n/).map(part => part.trim()).filter(Boolean);
    if (paragraphs.length >= 3) return paragraphs.join('\n\n');

    const source = paragraphs.join(' ');
    const sentences = source.split(/(?<=[.!?])\s+(?=[A-Z\[])/u).filter(Boolean);
    if (sentences.length >= 3) {
        const size = Math.ceil(sentences.length / 3);
        return [
            sentences.slice(0, size).join(' '),
            sentences.slice(size, size * 2).join(' '),
            sentences.slice(size * 2).join(' '),
        ].filter(Boolean).join('\n\n');
    }

    const clauses = source.split(/(?<=[,;:])\s+/u).filter(Boolean);
    if (clauses.length >= 2) {
        const splitAt = Math.ceil(clauses.length / 2);
        return `${clauses.slice(0, splitAt).join(' ')}\n\n${clauses.slice(splitAt).join(' ')}`;
    }

    const words = source.split(/\s+/);
    if (words.length < 8) return source;
    const firstBreak = Math.ceil(words.length / 3);
    const secondBreak = Math.ceil((words.length * 2) / 3);
    return [
        words.slice(0, firstBreak).join(' '),
        words.slice(firstBreak, secondBreak).join(' '),
        words.slice(secondBreak).join(' '),
    ].filter(Boolean).join('\n\n');
}

function NewApplication() {
    const navigate = useNavigate();
    const location = useLocation();
    const generationInFlight = useRef(false);

    const previousDraft = location.state || {};

    const [applicationType, setApplicationType] = useState(
        previousDraft.applicationType || ''
    );

    const [issueExplanation, setIssueExplanation] = useState(
        previousDraft.issueExplanation || ''
    );

    const [teacherId, setTeacherId] = useState(
        previousDraft.teacherId || ''
    );

    const [teachers, setTeachers] = useState([]);
    const [studentProfile, setStudentProfile] = useState({ fullName: '', department: '', studentNumber: '', email: '' });
    const [attachments, setAttachments] = useState(
        previousDraft.attachments || []
    );

    const [loadingTeachers, setLoadingTeachers] = useState(true);
    const [teacherLoadError, setTeacherLoadError] = useState('');
    const [generating, setGenerating] = useState(false);

    const [error, setError] = useState('');
    const [generationError, setGenerationError] = useState('');
    const [attachmentError, setAttachmentError] = useState('');

    const [generatedDraft, setGeneratedDraft] = useState(null);
    const [followUpQuestion, setFollowUpQuestion] = useState('');
    const [followUpAnswer, setFollowUpAnswer] = useState('');
    const [conversation, setConversation] = useState([]);

    // Load teachers and verify student session.
    useEffect(() => {
        let active = true;

        async function loadTeachers() {
            try {
                const {
                    data: { session },
                    error: sessionError,
                } = await supabase.auth.getSession();

                if (sessionError || !session) {
                    if (active) {
                        navigate('/student', { replace: true });
                    }
                    return;
                }

                const { data: profile, error: profileError } = await supabase
                    .from('students')
                    .select('full_name, department, student_number')
                    .eq('id', session.user.id)
                    .maybeSingle();

                if (profileError) throw profileError;
                if (active) {
                    setStudentProfile({
                        fullName: profile?.full_name || '',
                        department: profile?.department || '',
                        studentNumber: profile?.student_number || '',
                        email: session.user.email || '',
                    });
                }

                const { data, error: teacherError } = await supabase
                    .from('teachers')
                    .select('id, full_name')
                    .order('full_name');

                if (teacherError) {
                    console.error('Teacher loading error:', teacherError);
                    if (active) setTeacherLoadError('Teachers could not be loaded. Please try again.');
                    return;
                }

                if (active) {
                    setTeachers((data || []).filter(teacher => teacher.id && teacher.full_name));
                }
            } catch (err) {
                console.error('Loading error:', err);
                if (active) setTeacherLoadError('Teachers could not be loaded. Please try again.');
            } finally {
                if (active) {
                    setLoadingTeachers(false);
                }
            }
        }

        loadTeachers();

        return () => {
            active = false;
        };
    }, [navigate]);

    // File attachment handling.
    function handleAttachmentChange(event) {
        const selectedFiles = Array.from(event.target.files || []);

        setAttachmentError('');

        const newAttachments = [...attachments];

        for (const file of selectedFiles) {
            if (newAttachments.length >= MAX_ATTACHMENTS) {
                setAttachmentError(
                    `You can upload a maximum of ${MAX_ATTACHMENTS} files.`
                );
                break;
            }

            if (file.size > MAX_FILE_SIZE) {
                setAttachmentError(
                    `${file.name} exceeds the 10 MB file size limit.`
                );
                continue;
            }

            const extension = fileExtension(file.name);

            if (!ALLOWED_EXTENSIONS.includes(extension)) {
                setAttachmentError(
                    `${file.name} has an unsupported format.`
                );
                continue;
            }

            newAttachments.push({
                id: createId(),
                file,
            });
        }

        setAttachments(newAttachments);
        event.target.value = '';
    }

    function removeAttachment(id) {
        setAttachments(previous =>
            previous.filter(item => item.id !== id)
        );
    }

    // Generate AI application.
    async function generateDraft(event) {
        event.preventDefault();

        if (generationInFlight.current) return;

        setError('');
        setGenerationError('');
        setGeneratedDraft(null);

        if (!applicationType) {
            setError('Please select an application type.');
            return;
        }

        if (!followUpQuestion && issueExplanation.trim().length < 10) {
            setError(
                'Please provide at least 10 characters explaining your issue.'
            );
            return;
        }

        if (issueExplanation.length > MAX_EXPLANATION_LENGTH) {
            setError('Your explanation exceeds the 1500 character limit.');
            return;
        }

        if (followUpQuestion && !followUpAnswer.trim()) {
            setGenerationError('Please answer the follow-up question to continue.');
            return;
        }

        generationInFlight.current = true;
        setGenerating(true);

        try {
            const requestConversation = followUpQuestion
                ? [...conversation, { role: 'assistant', content: followUpQuestion }, { role: 'student', content: followUpAnswer.trim() }]
                : [];
            // STEP 1: Retrieve the current Supabase session.
            let {
                data: sessionData,
                error: sessionError,
            } = await supabase.auth.getSession();

            if (sessionError) {
                throw sessionError;
            }

            let session = sessionData.session;

            // STEP 2: Refresh session if necessary.
            if (!session?.access_token) {
                const {
                    data: refreshedData,
                    error: refreshError,
                } = await supabase.auth.refreshSession();

                if (refreshError || !refreshedData.session) {
                    throw new Error(
                        'Your session has expired. Please sign in again.'
                    );
                }

                session = refreshedData.session;
            }

            // STEP 3: Define access token.
            const accessToken = session.access_token;

            if (!accessToken) {
                throw new Error('No access token was found. Please sign in again.');
            }

            // The backend validates the bearer token before generating a draft.
            const response = await fetch(
                `${API_BASE_URL}/api/generate-application`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${accessToken}`,
                    },
                    body: JSON.stringify({
                        application_type: applicationType,
                        explanation: issueExplanation.trim(),
                        conversation: requestConversation,
                    }),
                }
            );

            const result = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(
                    result.error ||
                    `Application generation failed (${response.status}).`
                );
            }

            setConversation(requestConversation);
            setFollowUpAnswer('');
            if (result.needs_more_information) {
                setFollowUpQuestion(result.follow_up_question);
                return;
            }
            setFollowUpQuestion('');

            // STEP 6: Validate AI response.
            if (
                typeof result.subject !== 'string' ||
                !result.subject.trim() ||
                typeof result.description !== 'string' ||
                !result.description.trim()
            ) {
                throw new Error(
                    'The AI returned an incomplete application draft.'
                );
            }

            // STEP 7: Save AI review and generated draft.
            let draftDescription = ensureApplicationParagraphs(result.description);
            const dateRelated = /leave|attendance|fee|withdraw|date/i.test(applicationType);
            const hasDatePlaceholder = /\[(?:add|enter|insert)[^\]]*(?:date|time)[^\]]*\]/i.test(draftDescription);
            const hasDateValue = /\b(?:\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/.test(issueExplanation);
            if (dateRelated && !hasDatePlaceholder && !hasDateValue) {
                draftDescription = `${draftDescription.trim()}\n\nRelevant date(s): [Add date(s)]`;
            }

            setGeneratedDraft({
                subject: result.subject,
                description: draftDescription,
                urgency: ['Low', 'Normal', 'High'].includes(result.urgency)
                    ? result.urgency
                    : 'Normal',
                mistakes: Array.isArray(result.mistakes)
                    ? result.mistakes
                    : [],
                suggestions: Array.isArray(result.suggestions)
                    ? result.suggestions
                    : [],
                missing_information: Array.isArray(
                    result.missing_information
                )
                    ? result.missing_information
                    : [],
            });

        } catch (err) {
            console.error('Application generation error:', err);

            setGenerationError(
                err.message || 'Something went wrong. Please try again.'
            );
        } finally {
            generationInFlight.current = false;
            setGenerating(false);
        }
    }

    // Continue to final preview.
    function continueToPreview() {
        if (!generatedDraft) return;

        if (!generatedDraft.subject.trim()) {
            setGenerationError('Please enter an application subject.');
            return;
        }

        if (!generatedDraft.description.trim()) {
            setGenerationError('Please enter your application description.');
            return;
        }

        const selectedTeacher = teachers.find(
            teacher => teacher.id === teacherId
        );

        navigate('/application-preview', {
            state: {
                applicationType,
                issueExplanation,
                subject: generatedDraft.subject.trim(),
                description: generatedDraft.description.trim(),
                urgency: generatedDraft.urgency,
                teacherId: teacherId || null,
                teacherName: selectedTeacher?.full_name || 'Not assigned',
                studentName: studentProfile.fullName,
                department: studentProfile.department,
                studentNumber: studentProfile.studentNumber,
                studentEmail: studentProfile.email,
                attachments,
            },
        });
    }

    return (
        <div className="application-page">
            <div className="application-card">

                <Link to="/sdashboard" className="application-back">
                    ← Back to Dashboard
                </Link>

                <div className="application-heading">
                    <span className="application-eyebrow">
                        STUDENT PORTAL
                    </span>

                    <h1>New Application</h1>

                    <p>
                        Explain your issue. Our AI assistant will check
                        your writing and prepare a formal application.
                    </p>
                </div>

                <form
                    className="application-form"
                    onSubmit={generateDraft}
                >
                    <div className="application-field">
                        <label htmlFor="applicationType">
                            Application Type *
                        </label>

                        <select
                            id="applicationType"
                            value={applicationType}
                            onChange={e => {
                                setApplicationType(e.target.value);
                                setGeneratedDraft(null);
                            }}
                            required
                        >
                            <option value="">Select application type</option>
                            <option value="Leave Application">Leave Application</option>
                            <option value="Fee Concession">Fee Concession</option>
                            <option value="Course Withdrawal">Course Withdrawal</option>
                            <option value="Attendance Issue">Attendance Issue</option>
                            <option value="Academic Issue">Academic Issue</option>
                            <option value="Other">Other</option>
                        </select>
                    </div>

                    <div className="application-field">
                        <label htmlFor="teacher">
                            Assign to Teacher{' '}
                            <span className="optional-label">(Optional)</span>
                        </label>

                        <select
                            id="teacher"
                            value={teacherId}
                            onChange={e => setTeacherId(e.target.value)}
                            disabled={loadingTeachers}
                        >
                            <option value="">
                                {loadingTeachers
                                    ? 'Loading teachers...'
                                    : teacherLoadError
                                        ? 'Teacher list unavailable'
                                        : teachers.length
                                            ? 'No teacher selected'
                                            : 'No teachers found'}
                            </option>

                            {teachers.map(teacher => (
                                <option key={teacher.id} value={teacher.id}>
                                    {teacher.full_name}
                                </option>
                            ))}
                        </select>

                        {teacherLoadError && (
                            <small className="application-field-hint" role="alert">
                                {teacherLoadError}
                            </small>
                        )}

                        <small className="application-field-hint">
                            You can submit without selecting a teacher.
                        </small>
                    </div>

                    <div className="application-field">
                        <label htmlFor="explanation">
                            Explain Your Issue *
                        </label>

                        <textarea
                            id="explanation"
                            value={issueExplanation}
                            onChange={e => {
                                setIssueExplanation(
                                    e.target.value.slice(
                                        0,
                                        MAX_EXPLANATION_LENGTH
                                    )
                                );
                                setGeneratedDraft(null);
                            }}
                            placeholder="Explain your situation in your own words. Include relevant dates and details if applicable..."
                            rows={7}
                            required
                        />

                        <div className="application-character-count">
                            {issueExplanation.length}/{MAX_EXPLANATION_LENGTH}
                            {' '}characters
                        </div>
                    </div>

                    <div className="application-field">
                        <label htmlFor="attachments">
                            Supporting Documents
                        </label>

                        <div className="application-upload-area">
                            <input
                                id="attachments"
                                type="file"
                                multiple
                                accept=".pdf,.jpg,.jpeg,.png,.docx"
                                onChange={handleAttachmentChange}
                                disabled={attachments.length >= MAX_ATTACHMENTS}
                            />

                            <p>Upload PDF, JPG, PNG, or DOCX files.</p>

                            <small>
                                Maximum 5 files, 10 MB per file.
                            </small>
                        </div>

                        {attachmentError && (
                            <p className="application-error">
                                {attachmentError}
                            </p>
                        )}

                        {attachments.length > 0 && (
                            <div className="application-attachment-list">
                                {attachments.map(item => (
                                    <div
                                        className="application-file-info"
                                        key={item.id}
                                    >
                                        <span>
                                            {item.file.name}
                                            {' '}({formatFileSize(item.file.size)})
                                        </span>

                                        <button
                                            type="button"
                                            onClick={() => removeAttachment(item.id)}
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="application-ai-info">
                        <div className="application-ai-icon">AI</div>

                        <div>
                            <strong>AI Writing and Mistake Checker</strong>
                            <p>
                                Qwen3:4B will check your grammar, identify
                                missing information, generate a subject,
                                write your application, and determine its
                                urgency.
                            </p>
                        </div>
                    </div>

                    {error && (
                        <div className="application-error" role="alert">
                            {error}
                        </div>
                    )}

                    {generationError && (
                        <div className="application-error" role="alert">
                            {generationError}
                        </div>
                    )}

                    {followUpQuestion && (
                        <div className="application-follow-up" role="group" aria-label="AI follow-up question">
                            <strong>One more detail</strong>
                            <p>{followUpQuestion}</p>
                            <textarea
                                value={followUpAnswer}
                                onChange={event => setFollowUpAnswer(event.target.value.slice(0, MAX_EXPLANATION_LENGTH))}
                                rows={3}
                                maxLength={MAX_EXPLANATION_LENGTH}
                                placeholder="Type your answer here..."
                            />
                        </div>
                    )}

                    <button
                        type="submit"
                        className="application-generate"
                        disabled={generating}
                    >
                        {generating
                            ? 'Checking and Generating...'
                            : followUpQuestion
                                ? 'Answer & Continue →'
                                : 'Check Mistakes & Generate Draft →'}
                    </button>
                </form>

                {/* AI REVIEW SECTION */}
                {generatedDraft && (
                    <section className="ai-review-section">
                        <div className="ai-review-heading">
                            <span className="application-eyebrow">
                                AI REVIEW COMPLETE
                            </span>

                            <h2>Review Your Application</h2>

                            <p>
                                Read the feedback below, then review and
                                edit the generated application.
                            </p>
                        </div>

                        <div className="ai-review-card">
                            <h3>Writing Mistakes</h3>

                            {generatedDraft.mistakes.length > 0 ? (
                                <ul>
                                    {generatedDraft.mistakes.map((item, index) => (
                                        <li key={index}>{item}</li>
                                    ))}
                                </ul>
                            ) : (
                                <p>No major writing mistakes were identified.</p>
                            )}
                        </div>

                        <div className="ai-review-card">
                            <h3>Suggestions for Improvement</h3>

                            {generatedDraft.suggestions.length > 0 ? (
                                <ul>
                                    {generatedDraft.suggestions.map((item, index) => (
                                        <li key={index}>{item}</li>
                                    ))}
                                </ul>
                            ) : (
                                <p>No additional suggestions.</p>
                            )}
                        </div>

                        <div className="ai-review-card">
                            <h3>Information You May Need to Add</h3>

                            {generatedDraft.missing_information.length > 0 ? (
                                <ul>
                                    {generatedDraft.missing_information.map((item, index) => (
                                        <li key={index}>{item}</li>
                                    ))}
                                </ul>
                            ) : (
                                <p>No obvious missing information was identified.</p>
                            )}
                        </div>

                        <div className="ai-review-card ai-generated-draft">
                            <h3>Your Generated Application</h3>

                            <div className="application-field">
                                <label htmlFor="generated-subject">
                                    Application Subject
                                </label>

                                <input
                                    id="generated-subject"
                                    type="text"
                                    maxLength={160}
                                    value={generatedDraft.subject}
                                    onChange={e =>
                                        setGeneratedDraft(previous => ({
                                            ...previous,
                                            subject: e.target.value,
                                        }))
                                    }
                                />
                            </div>

                            <div className="application-field">
                                <label htmlFor="generated-description">
                                    Application Description
                                </label>

                                <textarea
                                    id="generated-description"
                                    rows={10}
                                    maxLength={3000}
                                    value={generatedDraft.description}
                                    onChange={e =>
                                        setGeneratedDraft(previous => ({
                                            ...previous,
                                            description: e.target.value,
                                        }))
                                    }
                                />
                            </div>

                            <div className="application-field">
                                <label htmlFor="generated-urgency">
                                    AI-Determined Urgency
                                </label>

                                <select
                                    id="generated-urgency"
                                    value={generatedDraft.urgency}
                                    onChange={e =>
                                        setGeneratedDraft(previous => ({
                                            ...previous,
                                            urgency: e.target.value,
                                        }))
                                    }
                                >
                                    <option value="Low">Low</option>
                                    <option value="Normal">Normal</option>
                                    <option value="High">High</option>
                                </select>

                                <small className="application-field-hint">
                                    AI suggests an urgency level. You can
                                    change it before continuing.
                                </small>
                            </div>
                        </div>

                        <div className="ai-review-actions">
                            <button
                                type="button"
                                className="application-generate"
                                onClick={continueToPreview}
                            >
                                Continue to Final Preview →
                            </button>

                            <button
                                type="button"
                                className="ai-edit-again"
                                onClick={() => {
                                    setGeneratedDraft(null);
                                    setGenerationError('');
                                }}
                            >
                                Edit Original Explanation
                            </button>
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
}

export default NewApplication;
