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
local dim = false

local function apply_win(win)
  for k, v in pairs(WIN_OPTS) do vim.wo[win][k] = v end
end

local function pcall_require(name, fn)
  local ok, mod = pcall(require, name)
  if ok then pcall(fn, mod) end
end

-- twilight needs a treesitter parser for the buffer; without one it errors on every
-- WinEnter. Plain text with no parser simply gets no dimming.
local function can_dim()
  local lang = vim.treesitter.language.get_lang(vim.bo.filetype)
  if not lang then return false end
  local ok, parser = pcall(vim.treesitter.get_parser, 0, lang, { error = false })
  return ok and parser ~= nil
end

function M.active() return saved ~= nil end

function M.dimmed() return saved ~= nil and dim end

-- Paragraph dimming (twilight) on/off while editorial mode stays active.
-- Off = proofreading: the whole document at full contrast.
function M.set_dim(on)
  if not saved then return end
  dim = on and true or false
  pcall_require("twilight", function(m) if dim and can_dim() then m.enable() else m.disable() end end)
end

function M.enable(opts)
  if saved then return end
  dim = not (opts and opts.dim == false)
  saved = { win = vim.api.nvim_get_current_win(), wo = {}, go = {}, diag = vim.diagnostic.is_enabled(),
            ibl = vim.b.ibl_enabled, scope = vim.b.miniindentscope_disable }
  for k, v in pairs(WIN_OPTS) do saved.wo[k] = vim.wo[saved.win][k]; vim.wo[saved.win][k] = v end
  for k, v in pairs(GLOBAL_OPTS) do saved.go[k] = vim.o[k]; vim.o[k] = v end
  vim.diagnostic.enable(false)
  vim.b.miniindentscope_disable = true
  pcall_require("ibl", function(m) m.setup_buffer(0, { enabled = false }) end)
  pcall_require("gitsigns", function(m) m.toggle_signs(false) end)
  pcall_require("copilot.command", function(m) m.disable() end)
  pcall_require("zen-mode", function(m)
    m.open({
      -- zen would enable twilight itself (and crash without a parser): we drive it
      plugins = { twilight = { enabled = false } },
      -- the zen float is a new window: it does not inherit our window options
      on_open = function(win) apply_win(win) end,
      -- zen closed by other means (:q, its own keys): keep our state in sync
      on_close = function() if saved then vim.schedule(M.disable) end end,
    })
  end)
  if dim and can_dim() then pcall_require("twilight", function(m) m.enable() end) end
end

function M.disable()
  if not saved then return end
  local s = saved
  saved = nil
  dim = false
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

-- :Editorial        toggle (dimmed to the current paragraph)
-- :Editorial proof  proofreading: editorial without dimming (also switches dimming off when active)
-- :Editorial dim    switch dimming back on
vim.api.nvim_create_user_command("Editorial", function(a)
  if a.args == "proof" then
    if saved then M.set_dim(false) else M.enable({ dim = false }) end
  elseif a.args == "dim" then
    if saved then M.set_dim(true) else M.enable() end
  else
    M.toggle()
  end
end, {
  nargs = "?",
  complete = function() return { "proof", "dim" } end,
  desc = "Toggle editorial (prose focus) mode",
})
vim.keymap.set("n", "<leader>ze", M.toggle, { desc = "Editorial mode" })
vim.keymap.set("n", "<leader>zp", function()
  if saved then M.set_dim(not dim) else M.enable({ dim = false }) end
end, { desc = "Editorial: proofread (toggle dimming)" })

return M
