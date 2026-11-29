-- Editorial mode: strip the editor down to prose. `:Editorial` / <leader>ze toggles.
-- Own state lives here (snapshot + restore); folke/zen-mode.nvim centres the column
-- and folke/twilight.nvim dims everything but the current paragraph.
local M = {}

local WIN_OPTS = {
  number = false, relativenumber = false, cursorline = false, cursorcolumn = false,
  signcolumn = "no", colorcolumn = "", foldcolumn = "0", list = false,
  wrap = true, linebreak = true, breakindent = true, spell = true,
}
local GLOBAL_OPTS = {
  laststatus = 0, showmode = false, ruler = false, showcmd = false,
  scrolloff = 999, cmdheight = 0, showtabline = 0,
}

local saved -- non-nil while active

local function pcall_require(name, fn)
  local ok, mod = pcall(require, name)
  if ok then pcall(fn, mod) end
end

function M.active() return saved ~= nil end

function M.enable()
  if saved then return end
  saved = { win = vim.api.nvim_get_current_win(), wo = {}, go = {}, diag = vim.diagnostic.is_enabled(),
            ibl = vim.b.ibl_enabled, scope = vim.b.miniindentscope_disable }
  for k, v in pairs(WIN_OPTS) do saved.wo[k] = vim.wo[saved.win][k]; vim.wo[saved.win][k] = v end
  for k, v in pairs(GLOBAL_OPTS) do saved.go[k] = vim.o[k]; vim.o[k] = v end
  vim.diagnostic.enable(false)
  vim.b.miniindentscope_disable = true
  pcall_require("ibl", function(m) m.setup_buffer(0, { enabled = false }) end)
  pcall_require("gitsigns", function(m) m.toggle_signs(false) end)
  pcall_require("copilot.command", function(m) m.disable() end)
  pcall_require("zen-mode", function(m) m.open() end)
  pcall_require("twilight", function(m) m.enable() end)
end

function M.disable()
  if not saved then return end
  local s = saved
  saved = nil
  pcall_require("twilight", function(m) m.disable() end)
  pcall_require("zen-mode", function(m) m.close() end)
  if vim.api.nvim_win_is_valid(s.win) then
    for k, v in pairs(s.wo) do vim.wo[s.win][k] = v end
  end
  for k, v in pairs(s.go) do vim.o[k] = v end
  vim.diagnostic.enable(s.diag)
  vim.b.miniindentscope_disable = s.scope
  pcall_require("ibl", function(m) m.setup_buffer(0, { enabled = true }) end)
  pcall_require("gitsigns", function(m) m.toggle_signs(true) end)
  pcall_require("copilot.command", function(m) m.enable() end)
end

function M.toggle()
  if saved then M.disable() else M.enable() end
end

vim.api.nvim_create_user_command("Editorial", M.toggle, { desc = "Toggle editorial (prose focus) mode" })
vim.keymap.set("n", "<leader>ze", M.toggle, { desc = "Editorial mode" })

return M
