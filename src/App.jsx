

import './App.css';
import homepageDesign from '../homepage-design.png';
import { Link } from 'react-router-dom';

function Register() {
  return (
    <main
      className="landing-page"
      aria-label="Student Application Tracker home"
    >
      <div className="landing-artwork">
        <img
          src={homepageDesign}
          alt="Student Application Tracker at UET: apply, track, and get updates."
        />

        <Link
          className="landing-card-link student-card-link"
          to="/student"
          aria-label="Continue as a student"
        />

        <Link
          className="landing-card-link teacher-card-link"
          to="/teacher"
          aria-label="Continue as a teacher"
        />

        <Link className="landing-admin-link" to="/admin">
          Admin Login
        </Link>
      </div>
    </main>
  );
}

export default Register;
