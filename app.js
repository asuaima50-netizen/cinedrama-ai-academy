const client = window.supabaseClient;

const openLoginBtn = document.getElementById("openLoginBtn");
const openSignupBtn = document.getElementById("openSignupBtn");
const logoutBtn = document.getElementById("logoutBtn");
const portalSection = document.getElementById("portalSection");
const welcomeUser = document.getElementById("welcomeUser");
const tierSelect = document.getElementById("tierSelect");
const amountInput = document.getElementById("amountInput");
const paymentForm = document.getElementById("paymentForm");
const portalMessage = document.getElementById("portalMessage");
const myPaymentsList = document.getElementById("myPaymentsList");
const unlockedResources = document.getElementById("unlockedResources");
const adminPanel = document.getElementById("adminPanel");
const adminPaymentsList = document.getElementById("adminPaymentsList");

const authModal = document.getElementById("authModal");
const authModalTitle = document.getElementById("authModalTitle");
const closeModalBtn = document.getElementById("closeModalBtn");
const authForm = document.getElementById("authForm");
const fullNameField = document.getElementById("fullNameField");
const fullNameInput = document.getElementById("fullNameInput");
const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");
const authSubmitBtn = document.getElementById("authSubmitBtn");
const authMessage = document.getElementById("authMessage");

let authMode = "login";
let currentUser = null;

function showMessage(el, text, type = "") {
  el.textContent = text;
  el.className = `msg ${type}`.trim();
  el.classList.remove("hidden");
}

function hideMessage(el) {
  el.classList.add("hidden");
  el.textContent = "";
}

function openAuthModal(mode) {
  authMode = mode;
  hideMessage(authMessage);
  authForm.reset();

  if (mode === "signup") {
    authModalTitle.textContent = "Create Student Account";
    fullNameField.classList.remove("hidden");
    fullNameInput.required = true;
    authSubmitBtn.textContent = "Sign Up";
  } else {
    authModalTitle.textContent = "Sign In";
    fullNameField.classList.add("hidden");
    fullNameInput.required = false;
    authSubmitBtn.textContent = "Sign In";
  }

  authModal.classList.remove("hidden");
}

function closeAuthModal() {
  authModal.classList.add("hidden");
}

openLoginBtn.addEventListener("click", () => openAuthModal("login"));
openSignupBtn.addEventListener("click", () => openAuthModal("signup"));
closeModalBtn.addEventListener("click", closeAuthModal);

authModal.addEventListener("click", (e) => {
  if (e.target === authModal) closeAuthModal();
});

document.querySelectorAll(".select-tier-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tier = btn.dataset.tier;
    const amount = btn.dataset.amount;

    tierSelect.value = tier;
    amountInput.value = amount;

    if (!currentUser) {
      openAuthModal("signup");
      showMessage(authMessage, `Create an account first to submit payment proof for ${tier} (₦${Number(amount).toLocaleString()}).`);
    } else {
      portalSection.classList.remove("hidden");
      portalSection.scrollIntoView({ behavior: "smooth" });
    }
  });
});

tierSelect.addEventListener("change", () => {
  const selectedOption = tierSelect.options[tierSelect.selectedIndex];
  const defaultAmount = selectedOption?.dataset?.amount;
  if (defaultAmount) amountInput.value = defaultAmount;
});

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideMessage(authMessage);

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!client) {
    showMessage(authMessage, "Supabase client is not initialized. Check config.js.", "error");
    return;
  }

  authSubmitBtn.disabled = true;

  try {
    if (authMode === "signup") {
      const fullName = fullNameInput.value.trim();
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName }
        }
      });

      if (error) throw error;

      if (data.user) {
        await client.from("profiles").upsert({
          id: data.user.id,
          email: data.user.email,
          full_name: fullName
        });
      }

      showMessage(authMessage, "Account created! Check your email if confirmation is enabled, or sign in.", "success");
    } else {
      const { error } = await client.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;
      closeAuthModal();
    }
  } catch (err) {
    showMessage(authMessage, err.message || "Authentication failed.", "error");
  } finally {
    authSubmitBtn.disabled = false;
  }
});

logoutBtn.addEventListener("click", async () => {
  if (!client) return;
  await client.auth.signOut();
});

paymentForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideMessage(portalMessage);

  if (!currentUser) {
    showMessage(portalMessage, "Please sign in first.", "error");
    return;
  }

  const tier = tierSelect.value;
  const amount = Number(amountInput.value);
  const senderName = document.getElementById("senderNameInput").value.trim();
  const reference = document.getElementById("proofRefInput").value.trim();

  try {
    const { error } = await client.from("payments").insert({
      user_id: currentUser.id,
      user_email: currentUser.email,
      package_tier: tier,
      amount: amount,
      sender_name: senderName,
      reference: reference,
      status: "pending"
    });

    if (error) throw error;

    paymentForm.reset();
    tierSelect.value = tier;
    amountInput.value = amount;
    showMessage(portalMessage, "Payment proof submitted! Status is now pending admin verification.", "success");
    await loadStudentPortal();
  } catch (err) {
    showMessage(portalMessage, err.message || "Could not submit payment proof.", "error");
  }
});

async function checkIsAdmin(user) {
  if (!user || !client) return false;
  try {
    const { data, error } = await client
      .from("admins")
      .select("id")
      .or(`user_id.eq.${user.id},email.eq.${user.email}`)
      .limit(1);

    if (error) return false;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}

async function loadStudentPortal() {
  if (!currentUser || !client) return;

  welcomeUser.textContent = `Signed in as ${currentUser.email}`;

  const { data: payments, error } = await client
    .from("payments")
    .select("*")
    .eq("user_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    myPaymentsList.innerHTML = `<div class="msg error">${error.message}</div>`;
    return;
  }

  if (!payments || payments.length === 0) {
    myPaymentsList.innerHTML = `<p class="section-subtitle">No payment submissions yet. Select a tier above and submit your OPay transfer details.</p>`;
    unlockedResources.innerHTML = "";
    return;
  }

  const rows = payments.map((p) => {
    const statusClass = p.status === "approved" ? "status-approved" : "status-pending";
    return `
      <tr>
        <td>${p.package_tier || "-"}</td>
        <td>₦${Number(p.amount || 0).toLocaleString()}</td>
        <td>${p.reference || "-"}</td>
        <td><span class="status-pill ${statusClass}">${p.status || "pending"}</span></td>
      </tr>
    `;
  }).join("");

  myPaymentsList.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Tier</th>
            <th>Amount</th>
            <th>Reference</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  const approvedTiers = [...new Set(
    payments
      .filter((p) => p.status === "approved")
      .map((p) => p.package_tier)
      .filter(Boolean)
  )];

  if (approvedTiers.length === 0) {
    unlockedResources.innerHTML = `<div class="msg">Your private WhatsApp group link and tier resources will unlock here once an admin approves your payment.</div>`;
    return;
  }

  const { data: resources } = await client
    .from("package_resources")
    .select("*")
    .in("package_tier", approvedTiers);

  if (!resources || resources.length === 0) {
    unlockedResources.innerHTML = `
      <div class="msg success">
        Approved tier(s): <strong>${approvedTiers.join(", ")}</strong>. Add your tier links inside the <code>package_resources</code> table in Supabase to display them here automatically.
      </div>
    `;
    return;
  }

  unlockedResources.innerHTML = resources.map((res) => `
    <div class="payment-box">
      <strong>${res.package_tier} Access Unlocked</strong>
      ${res.whatsapp_link ? `<div>WhatsApp Group: <a href="${res.whatsapp_link}" target="_blank" rel="noopener noreferrer" style="color:#ff8bc2;text-decoration:underline;">Join ${res.package_tier} Group</a></div>` : ""}
      ${res.resource_url ? `<div>Course / Resource Link: <a href="${res.resource_url}" target="_blank" rel="noopener noreferrer" style="color:#ff8bc2;text-decoration:underline;">Open Resource</a></div>` : ""}
      ${res.notes ? `<div>${res.notes}</div>` : ""}
    </div>
  `).join("");
}

async function loadAdminPanel() {
  if (!client) return;

  const { data: submissions, error } = await client
    .from("payments")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    adminPaymentsList.innerHTML = `<div class="msg error">${error.message}</div>`;
    return;
  }

  if (!submissions || submissions.length === 0) {
    adminPaymentsList.innerHTML = `<p class="section-subtitle">No payment submissions found.</p>`;
    return;
  }

  const rows = submissions.map((item) => {
    const isApproved = item.status === "approved";
    const statusClass = isApproved ? "status-approved" : "status-pending";
    return `
      <tr>
        <td>${item.user_email || item.sender_name || "-"}</td>
        <td>${item.package_tier || "-"}</td>
        <td>₦${Number(item.amount || 0).toLocaleString()}</td>
        <td>${item.reference || "-"}</td>
        <td><span class="status-pill ${statusClass}">${item.status || "pending"}</span></td>
        <td>
          ${isApproved
            ? `<span>Approved</span>`
            : `<button class="btn btn-primary btn-sm approve-btn" data-id="${item.id}">Approve</button>`
          }
        </td>
      </tr>
    `;
  }).join("");

  adminPaymentsList.innerHTML = `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Student</th>
            <th>Tier</th>
            <th>Amount</th>
            <th>Reference</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  document.querySelectorAll(".approve-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const paymentId = btn.dataset.id;
      btn.disabled = true;
      btn.textContent = "Approving...";

      const { error: updateError } = await client
        .from("payments")
        .update({ status: "approved" })
        .eq("id", paymentId);

      if (updateError) {
        showMessage(portalMessage, updateError.message, "error");
        btn.disabled = false;
        btn.textContent = "Approve";
        return;
      }

      await loadAdminPanel();
      await loadStudentPortal();
    });
  });
}

async function syncAuthState(session) {
  currentUser = session?.user || null;

  if (currentUser) {
    openLoginBtn.classList.add("hidden");
    openSignupBtn.classList.add("hidden");
    logoutBtn.classList.remove("hidden");
    portalSection.classList.remove("hidden");

    await loadStudentPortal();

    const isAdmin = await checkIsAdmin(currentUser);
    if (isAdmin) {
      adminPanel.classList.remove("hidden");
      await loadAdminPanel();
    } else {
      adminPanel.classList.add("hidden");
    }
  } else {
    openLoginBtn.classList.remove("hidden");
    openSignupBtn.classList.remove("hidden");
    logoutBtn.classList.add("hidden");
    portalSection.classList.add("hidden");
    adminPanel.classList.add("hidden");
  }
}

async function init() {
  if (!client) return;
  const { data } = await client.auth.getSession();
  await syncAuthState(data.session);

  client.auth.onAuthStateChange(async (_event, session) => {
    await syncAuthState(session);
  });
}

init();
                                           
