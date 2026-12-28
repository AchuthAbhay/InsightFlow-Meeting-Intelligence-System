// Login and sign up forms

const field = (id) => document.getElementById(id);

document.querySelectorAll('[data-shows]').forEach((button) => {
    button.addEventListener('click', () => {
        const input = field(button.dataset.shows);
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        button.textContent = show ? 'Hide' : 'Show';
    });
});

function showMessage(form, text, type = 'error') {
    const message = form.querySelector('.message');
    message.textContent = text;
    message.className = `message ${type}`;
    message.hidden = false;
    message.scrollIntoView({ block: 'nearest' });
}

/** Send a form to the server, then open the next page or show what went wrong. */
async function submitForm(form, url, details, nextPage) {
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(details)
        });
        const data = await response.json();
        if (data.success) {
            window.location.href = nextPage;
            return;
        }
        showMessage(form, data.error || 'That did not work. Please try again.');
    } catch (error) {
        showMessage(form, 'Could not reach the server. Please try again.');
    }
    button.disabled = false;
}

const loginForm = field('loginForm');
if (loginForm) {
    if (new URLSearchParams(window.location.search).get('welcome') === 'true') {
        showMessage(loginForm, 'Your account is ready. You can log in now.', 'success');
    }

    loginForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const email = field('email').value.trim();
        const password = field('password').value;
        if (!email || !password) return showMessage(loginForm, 'Enter your email and password.');
        submitForm(loginForm, '/api/login', { email, password, remember: field('remember').checked }, '/dashboard');
    });
}

const signupForm = field('signupForm');
if (signupForm) {
    field('password').addEventListener('input', (event) => {
        const password = event.target.value;
        const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((kind) => kind.test(password)).length;
        let hint = 'At least 8 characters';
        if (password.length >= 8) hint = kinds >= 3 ? 'Good password' : 'Long enough. Capitals, numbers or symbols make it stronger';
        field('passwordHint').textContent = hint;
    });

    signupForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const details = {
            firstName: field('firstName').value.trim(),
            lastName: field('lastName').value.trim(),
            email: field('email').value.trim(),
            password: field('password').value,
            useCase: field('useCase').value,
            newsletter: false,
            agreeTerms: field('terms').checked
        };
        if (!details.firstName || !details.lastName || !details.email || !details.password) return showMessage(signupForm, 'Fill in every field.');
        if (details.password.length < 8) return showMessage(signupForm, 'The password needs at least 8 characters.');
        if (details.password !== field('confirmPassword').value) return showMessage(signupForm, 'The two passwords are different.');
        if (!details.agreeTerms) return showMessage(signupForm, 'Tick the box about AssemblyAI and Groq to continue.');
        submitForm(signupForm, '/api/signup', details, '/login?welcome=true');
    });
}
