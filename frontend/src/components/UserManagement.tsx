import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { useApp } from "../context";
import type { AppUser, PermissionGroup, Role } from "../types";
import Modal from "./Modal";

type Tab = "Roles & permissions" | "Users";

export default function UserManagement({ isDeveloper }: { isDeveloper: boolean }) {
  const { toast } = useApp();
  const [tab, setTab] = useState<Tab>("Roles & permissions");
  const [roles, setRoles] = useState<Role[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [groups, setGroups] = useState<PermissionGroup[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [roleName, setRoleName] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [activeModule, setActiveModule] = useState("sea_tracker");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userUsername, setUserUsername] = useState("");
  const [userPassword, setUserPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [userActive, setUserActive] = useState(true);
  const [userRoleId, setUserRoleId] = useState<number | "">("");
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [editingDeveloperUser, setEditingDeveloperUser] = useState(false);
  const [userModalOpen, setUserModalOpen] = useState(false);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try {
      await fn();
      await load();
      if (ok) toast(ok, "success");
    } catch (e) {
      toast(e instanceof ApiError || e instanceof Error ? e.message : String(e), "error");
    }
  };

  const load = async () => {
    const [roleRows, userRows, definition] = await Promise.all([
      api.get<Role[]>("/api/roles"),
      api.get<AppUser[]>("/api/users"),
      api.get<{ groups: PermissionGroup[] }>("/api/permissions"),
    ]);
    setRoles(roleRows);
    setUsers(userRows);
    setGroups(definition.groups);
  };

  useEffect(() => { load().catch((e) => toast(e.message, "error")); }, []);

  const selectRole = (role: Role) => {
    setSelectedRoleId(role.id);
    setRoleName(role.name);
    setRoleDescription(role.description ?? "");
    setRolePermissions(role.permissions);
  };

  const startNewRole = () => {
    setSelectedRoleId(null);
    setRoleName("");
    setRoleDescription("");
    setRolePermissions(Object.fromEntries(groups.map((g) => [g.key, []])));
  };

  const togglePermission = (groupKey: string, permission: string) => {
    setRolePermissions((current) => {
      const values = current[groupKey] ?? [];
      return { ...current, [groupKey]: values.includes(permission) ? values.filter((v) => v !== permission) : [...values, permission] };
    });
  };

  const toggleAll = (group: PermissionGroup) => {
    setRolePermissions((current) => ({
      ...current,
      [group.key]: (current[group.key]?.length ?? 0) === group.permissions.length ? [] : [...group.permissions],
    }));
  };

  const MODULE_TABS = [
    { key: "sea_tracker", label: "Sea Tracker" },
    { key: "air_tracker", label: "Air Tracker" },
    { key: "action_board", label: "Action Board" },
    { key: "dashboard", label: "Dashboard" },
    { key: "lists", label: "Lists" },
    { key: "closed_jobs", label: "Closed Jobs" },
    { key: "user_management", label: "User Management" },
  ];

  const moduleCount = (module: string) => {
    const moduleGroups = groups.filter((group) => group.module === module);
    const total = moduleGroups.reduce((sum, group) => sum + group.permissions.length, 0);
    const selected = moduleGroups.reduce((sum, group) =>
      sum + (rolePermissions[group.key] ?? []).filter((permission) => group.permissions.includes(permission)).length, 0);
    return { selected, total };
  };

  const saveRole = () => run(async () => {
    const body = { name: roleName, description: roleDescription || null, permissions: rolePermissions };
    if (selectedRoleId) await api.put(`/api/roles/${selectedRoleId}`, body);
    else await api.post("/api/roles", body);
  }, "Role saved");

  const resetUserForm = () => {
    setEditingUserId(null);
    setUserName("");
    setUserEmail("");
    setUserUsername("");
    setUserPassword("");
    setCurrentPassword("");
    setUserActive(true);
    setUserRoleId("");
    setEditingDeveloperUser(false);
  };

  const openNewUser = () => {
    resetUserForm();
    setUserModalOpen(true);
  };

  const closeUserModal = () => {
    setUserModalOpen(false);
    resetUserForm();
  };

  const editUser = (user: AppUser) => {
    setEditingUserId(user.id);
    setUserName(user.full_name);
    setUserEmail(user.email);
    setUserUsername(user.username ?? "");
    setUserPassword("");
    setCurrentPassword("");
    setUserActive(user.active);
    setUserRoleId(user.role_id ?? "");
    setEditingDeveloperUser(user.is_developer || user.username?.toLowerCase() === "developer");
    setUserModalOpen(true);
  };

  const saveUser = () => run(async () => {
    const body = {
      full_name: userName,
      email: userEmail,
      username: userUsername.trim() || null,
      password: userPassword || null,
      role_id: userRoleId === "" ? null : Number(userRoleId),
      active: userActive,
      ...(editingDeveloperUser ? { current_password: currentPassword } : {}),
    };
    if (editingUserId) await api.put(`/api/users/${editingUserId}`, body);
    else await api.post("/api/users", body);
    resetUserForm();
    setUserModalOpen(false);
  }, editingUserId ? "User updated" : "User added");

  const toggleUserStatus = (user: AppUser) => run(async () => {
    await api.put(`/api/users/${user.id}`, {
      full_name: user.full_name,
      email: user.email,
      username: user.username,
      password: null,
      role_id: user.role_id,
      active: !user.active,
    });
  }, user.active ? "User deactivated" : "User activated");

  return (
    <div className="mx-auto max-w-[1500px] p-4">
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h1 className="text-lg font-bold text-navy-800">User Management</h1>
          <p className="mt-1 text-xs text-slate-500">Manage account access and role permissions.</p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {(["Roles & permissions", "Users"] as Tab[]).map((item) => (
          <button key={item} onClick={() => setTab(item)}
            className={`border-b-2 px-4 py-2 text-xs font-semibold ${tab === item ? "border-navy-800 text-navy-800" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {item}
          </button>
        ))}
      </div>

      {tab === "Roles & permissions" && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[250px_1fr]">
          <aside className="card h-fit overflow-hidden">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Roles</span>
              <button onClick={startNewRole} className="rounded bg-navy-800 px-2 py-1 text-xs font-bold text-white">＋ New</button>
            </div>
            {roles.map((role) => (
              <button key={role.id} onClick={() => selectRole(role)}
                className={`block w-full border-b px-3 py-3 text-left ${selectedRoleId === role.id ? "bg-sky-50" : "hover:bg-slate-50"}`}>
                <div className="font-semibold text-slate-800">{role.name}</div>
                <div className="mt-0.5 text-xs text-slate-500">{role.description || "Custom role"}</div>
              </button>
            ))}
          </aside>

          <section className="card overflow-hidden">
            <div className="grid gap-3 border-b bg-slate-50 p-3 md:grid-cols-2">
              <label className="text-xs font-bold uppercase text-slate-500">Role name
                <input className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800" value={roleName}
                  onChange={(e) => setRoleName(e.target.value)} placeholder="e.g. Operations Manager" />
              </label>
              <label className="text-xs font-bold uppercase text-slate-500">Description
                <input className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800" value={roleDescription}
                  onChange={(e) => setRoleDescription(e.target.value)} placeholder="Brief role description" />
              </label>
            </div>

            <div className="flex overflow-x-auto border-b border-[#162A42] bg-[#0B192C] text-white">
              {MODULE_TABS.map((module) => {
                const count = moduleCount(module.key);
                return (
                  <button key={module.key} onClick={() => setActiveModule(module.key)}
                    className={`whitespace-nowrap border-b-2 px-4 py-3 text-xs font-semibold ${activeModule === module.key ? "border-[#38BDF8] bg-white/[0.08] text-white" : "border-transparent text-slate-300 hover:bg-white/[0.04]"}`}>
                    {module.label} <span className="ml-1 text-xs opacity-70">{count.selected}/{count.total}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 bg-slate-100 p-3">
              {groups.filter((group) => group.module === activeModule).map((group) => {
                const selected = rolePermissions[group.key] ?? [];
                const allSelected = selected.length === group.permissions.length;
                const isOpen = openGroups[group.key] !== false;
                return (
                  <div key={group.key} className="overflow-hidden rounded-md border border-slate-300 bg-white">
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <button onClick={() => setOpenGroups((current) => ({ ...current, [group.key]: !isOpen }))} className="flex items-center gap-2 text-left">
                        <span className="text-slate-500">{isOpen ? "⌄" : "›"}</span>
                        <span className="text-xs font-bold text-navy-800">{group.title}</span>
                        <span className="text-xs text-slate-400">{selected.length}/{group.permissions.length} selected</span>
                      </button>
                      <button onClick={() => toggleAll(group)} className="flex items-center gap-2 text-xs font-semibold text-navy-700">
                        <span>Select all</span>
                        <span className={`flex h-4 w-4 items-center justify-center rounded-sm border ${allSelected ? "border-navy-800 bg-navy-800 text-white" : "border-slate-400 bg-white"}`}>
                          {allSelected ? "✓" : ""}
                        </span>
                      </button>
                    </div>
                    {isOpen && (
                      <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-t px-4 py-3 sm:grid-cols-3 lg:grid-cols-5">
                        {group.permissions.map((permission) => (
                          <label key={permission} className="flex items-center gap-2 text-xs font-medium capitalize text-slate-700">
                            <input type="checkbox" className="h-4 w-4 accent-[#14325c]" checked={selected.includes(permission)}
                              onChange={() => togglePermission(group.key, permission)} />
                            {permission.replace("_", " ")}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-end gap-2 border-t bg-slate-50 px-4 py-3">
              {selectedRoleId && !roles.find((r) => r.id === selectedRoleId)?.is_system && (
                <button className="mr-auto text-xs font-semibold text-red-600"
                  onClick={() => window.confirm("Delete this role?") && run(() => api.del(`/api/roles/${selectedRoleId}`), "Role deleted")}>Delete role</button>
              )}
              <button className="btn" onClick={startNewRole}>Cancel</button>
              <button className="btn btn-primary" disabled={!roleName.trim()} onClick={saveRole}>Save role</button>
            </div>
          </section>
        </div>
      )}

      {tab === "Users" && (
        <div className="mt-4">
          <div className="mb-3 flex justify-end">
            <button type="button" onClick={openNewUser} className="inline-flex items-center gap-2 rounded-md bg-navy-800 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-navy-700">
              <span className="text-lg leading-none">＋</span>
              New User
            </button>
          </div>
          <section className="card overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-2">User</th><th>Email</th><th>Role</th><th>Status</th><th className="px-4">Action</th></tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-t">
                    <td className="px-4 py-3 font-semibold text-slate-800">{user.full_name}</td>
                    <td className="py-3 text-slate-600">{user.email}</td>
                    <td className="py-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{user.role_name || "No role"}</span></td>
                    <td className="py-3">
                      {user.is_developer || user.username?.toLowerCase() === "developer" ? (
                        <span role="img" aria-label={user.active ? "Active" : "Inactive"} title={user.active ? "Active" : "Inactive"}
                          className={`inline-block h-3 w-3 rounded-full ${user.active ? "bg-emerald-500" : "bg-slate-400"}`} />
                      ) : (
                        <button type="button" role="switch" aria-checked={user.active}
                          aria-label={`Set ${user.full_name} ${user.active ? "inactive" : "active"}`}
                          onClick={() => toggleUserStatus(user)}
                          className={`relative h-5 w-9 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${user.active ? "bg-[#6EE7B7]" : "bg-slate-300"}`}>
                          <span className={`absolute left-1 top-1 h-3 w-3 rounded-full bg-white shadow transition-transform ${user.active ? "translate-x-4" : "translate-x-0"}`} />
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {user.is_developer || user.username?.toLowerCase() === "developer" ? (
                        isDeveloper ? (
                          <button onClick={() => editUser(user)} className="mr-3 font-semibold text-navy-700">Edit</button>
                        ) : (
                          <span className="text-slate-500">Protected</span>
                        )
                      ) : (
                        <>
                          <button onClick={() => editUser(user)} className="mr-3 font-semibold text-navy-700">Edit</button>
                          <button onClick={() => window.confirm(`Delete ${user.full_name}?`) && run(() => api.del(`/api/users/${user.id}`), "User deleted")} className="font-semibold text-red-600">Delete</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {users.length === 0 && <div className="p-8 text-center text-xs text-slate-500">No users have been added.</div>}
          </section>
        </div>
      )}

      {userModalOpen && (
        <Modal title={editingUserId ? "Edit user" : "Add user"} onClose={closeUserModal} wide>
          <div className="space-y-5">
            <label className="block text-[10px] font-bold uppercase text-slate-500">Full name
              <input className="mt-2 h-12 w-full rounded-md border border-slate-300 px-4 text-xs text-slate-800" value={userName} onChange={(e) => setUserName(e.target.value)} />
            </label>
            <label className="block text-[10px] font-bold uppercase text-slate-500">Email
              <input type="email" className="mt-2 h-12 w-full rounded-md border border-slate-300 px-4 text-xs text-slate-800" value={userEmail} onChange={(e) => setUserEmail(e.target.value)} />
            </label>
            <label className="block text-[10px] font-bold uppercase text-slate-500">Username
              <input autoComplete="off" className="mt-2 h-12 w-full rounded-md border border-slate-300 px-4 text-xs text-slate-800" value={userUsername} onChange={(e) => setUserUsername(e.target.value)} />
            </label>
            <label className="block text-[10px] font-bold uppercase text-slate-500">{editingUserId ? "New password (optional)" : "Password"}
              <input type="password" autoComplete="new-password" className="mt-2 h-12 w-full rounded-md border border-slate-300 px-4 text-xs text-slate-800" value={userPassword} onChange={(e) => setUserPassword(e.target.value)} />
            </label>
            {editingDeveloperUser && (
              <label className="block text-[10px] font-bold uppercase text-slate-500">Current password
                <input type="password" autoComplete="current-password" className="mt-2 h-12 w-full rounded-md border border-slate-300 px-4 text-xs text-slate-800" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
              </label>
            )}
            <label className="block text-[10px] font-bold uppercase text-slate-500">Role
              <select className="mt-2 h-12 w-full rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-800" value={userRoleId}
                onChange={(e) => setUserRoleId(e.target.value === "" ? "" : Number(e.target.value))}>
                <option value="">No role</option>
                {roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
            </label>
            <div className="flex items-center justify-between rounded-md border border-slate-200 px-4 py-3">
              <span className="text-xs font-bold uppercase text-slate-500">Account status</span>
              <button type="button" role="switch" aria-checked={userActive}
                aria-label={`Set account ${userActive ? "inactive" : "active"}`}
                onClick={() => setUserActive((active) => !active)}
                className={`relative h-5 w-9 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${userActive ? "bg-[#6EE7B7]" : "bg-slate-300"}`}>
                <span className={`absolute left-1 top-1 h-3 w-3 rounded-full bg-white shadow transition-transform ${userActive ? "translate-x-4" : "translate-x-0"}`} />
              </button>
            </div>
            <button type="button" className="h-12 w-full rounded-md bg-navy-800 text-xs font-bold text-white shadow-sm hover:bg-navy-700 disabled:cursor-not-allowed disabled:bg-slate-400" disabled={!userName.trim() || !userEmail.trim() || (editingDeveloperUser && !currentPassword)} onClick={saveUser}>
              {editingUserId ? "Update user" : "Add user"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
