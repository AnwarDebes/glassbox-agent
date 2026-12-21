// Shared by the benchmark pages: one record of what was done, kept in localStorage so a checker can read it from any page.
const S = JSON.parse(localStorage.getItem('bench') || '{}');
function rec(k, v) { S[k] = v; localStorage.setItem('bench', JSON.stringify(S)); }
function push(k, v) { rec(k, (S[k] || []).concat([v])); }
addEventListener('input', e => { const n = e.target.name || e.target.id; if (n) rec('f_' + n, e.target.type === 'checkbox' ? e.target.checked : e.target.value); }, true);
addEventListener('change', e => { const n = e.target.name || e.target.id; if (n) rec('f_' + n, e.target.type === 'checkbox' ? e.target.checked : e.target.value); }, true);
addEventListener('scroll', () => { rec('scrollY', Math.round(scrollY)); const m = document.querySelector('[data-mark]'); if (m) { const r = m.getBoundingClientRect(); rec('markInView', r.top >= 0 && r.bottom <= innerHeight); } }, {passive: true});
document.addEventListener('DOMContentLoaded', () => { document.querySelector('header nav') || document.body.insertAdjacentHTML('afterbegin',
  '<header><b class="logo">Nordlys Shop</b><nav><a href="index.html">Home</a><a href="products.html">Products</a><a href="contact.html">Contact</a><a href="login.html">Sign in</a>' +
  '<span class="menu" id="acct"><span class="menu-head" tabindex="0">Account</span><span class="menu-body" hidden><a href="#" data-m="Orders">Orders</a><a href="#" data-m="Settings">Settings</a></span></span></nav></header>');
  const a = document.getElementById('acct'); if (a) { a.addEventListener('mouseover', () => { a.querySelector('.menu-body').hidden = false; }); a.addEventListener('mouseleave', () => { a.querySelector('.menu-body').hidden = true; });
    a.querySelectorAll('[data-m]').forEach(x => x.addEventListener('click', e => { e.preventDefault(); rec('menu', x.dataset.m); })); }
  document.body.insertAdjacentHTML('beforeend', '<footer><a href="help.html">Help</a><a href="#privacy">Privacy</a><a href="#terms">Terms</a><a href="contact.html">Contact</a></footer>'); });
