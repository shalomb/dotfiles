-- lua
-- debugging and diagnostics

local vim = vim

-- vim.lsp.with() is deprecated as of NeoVim 0.11+ (removed guidance in 0.12 checkhealth).
-- vim.o.winborder is the built-in global replacement for floating window borders,
-- covering hover/signature-help popups (and other floats) without per-handler wrapping.
vim.o.winborder = 'rounded'

vim.diagnostic.config({
  virtual_text = true,
  signs = true,
  severity_sort = true,
  underline = true,
  update_in_insert = false,
  float = {
    show_header = false,
    header = 'Diag',
    prefix = '> ',
    source = 'always',
    border = "double",
    format = function(diagnostic)
      return string.format(
        "%s\n%s: %s -> %s",
        diagnostic.message,
        diagnostic.source,
        diagnostic.code,
        vim.api.nvim_buf_get_option(0, "filetype")
      )
    end,
  },
})

-- Prose lint (write-good via none-ls: passive voice, weasel words) should not nag:
-- no underline, no inline text. Signs, the location list and open_float() still show it.
-- none-ls gives each source its own anonymous namespace, so filter by diagnostic source.
local quiet_sources = { write_good = true, ["write-good"] = true }
for _, name in ipairs({ "underline", "virtual_text" }) do
  local handler = vim.diagnostic.handlers[name]
  local show = handler.show
  handler.show = function(namespace, bufnr, diagnostics, opts)
    local loud = vim.tbl_filter(function(d)
      return not quiet_sources[d.source or ""]
    end, diagnostics)
    return show(namespace, bufnr, loud, opts)
  end
end

-- Modern diagnostic signs configuration
local signs = {
  Error = "✘",
  Warning = "▲", 
  Hint = "⚑",
  Information = ""
}

for type, icon in pairs(signs) do
  local hl = "DiagnosticSign" .. type
  vim.fn.sign_define(hl, {
    text = icon,
    texthl = hl,
    numhl = ""
  })
end

local luasnip = require("luasnip")
local augroup = vim.api.nvim_create_augroup("luasnip-expand", { clear = true })
local autocmd = vim.api.nvim_create_autocmd

-- disable diagnostics in insert mode
-- https://www.reddit.com/r/neovim/comments/uf35lo/comment/i6s4ai9/

-- autocmd('ModeChanged', {
--   group = augroup,
--   pattern = { 'n:i', 'n:v', 'i:v' },
--   callback = function() vim.diagnostic.disable() end,
-- })

-- autocmd('ModeChanged', {
--   group = augroup,
--   pattern = 'i:n',
--   callback = function()
--     vim.diagnostic.enable()
--   end,
-- })

-- autocmd({ 'CursorHold' }, {
--   desc = 'Show box with diagnostics for current line',
--   pattern = '*',
--   callback = function()
--     vim.diagnostic.open_float({ focusable = false })
--   end,
--   group = augroup,
-- })

-- -- disable diagnostics in snippet expansion
-- -- https://www.reddit.com/r/neovim/comments/ug2s4s/disable_diagnostic_while_expanding_luasnip/
-- autocmd("ModeChanged", {
--   group    = augroup,
--   pattern  = "*:s",
--   callback = function()
--     if luasnip.in_snippet() then
--       return vim.diagnostic.disable()
--     end
--   end
-- })

-- autocmd("ModeChanged", {
--   group    = augroup,
--   pattern  = "[is]:n",
--   callback = function()
--     if luasnip.in_snippet() then
--       return vim.diagnostic.enable()
--     end
--   end
-- })
