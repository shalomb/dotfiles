-- lua

local vim = vim

vim.opt.completeopt = { "menu", "menuone", "noinsert", "noselect" }

local mason = require('mason')
-- Updated to use vim.lsp.config for Neovim 0.11+
-- local whichkey = require("which-key")

mason.setup({
  ui = {
    icons = {
      package_installed = "✓",
      package_pending = "➜",
      package_uninstalled = "✗"
    },
    border = 'rounded'
  },
  log_level = vim.log.levels.INFO,
  max_concurrent_installers = 8,
})

local mason_lspconfig = require('mason-lspconfig')
local mti = require('mason-tool-installer')


mti.setup {

  -- a list of all tools you want to ensure are installed upon
  -- start; they should be the names Mason uses for each tool
  ensure_installed = {
    -- language servers (match language_servers in lsp.lua)
    'bash-language-server',
    'gopls',
    'json-lsp',
    'lua-language-server',
    'pyright',
    'rust-analyzer',
    'terraform-ls',
    'tflint',
    'yaml-language-server',
    -- formatters / linters (used via none-ls)
    'gofumpt',
    'golangci-lint',
    'shellcheck',
    'shfmt',
    'stylua',
    'yamlfmt',
    -- debuggers
    'debugpy',
    'delve',
  },

  -- if set to true this will check each tool for updates. If updates
  -- are available the tool will be updated. This setting does not
  -- affect :MasonToolsUpdate or :MasonToolsInstall.
  -- Default: false
  auto_update = false,

  -- automatically install / update on startup. If set to false nothing
  -- will happen on startup. You can use :MasonToolsInstall or
  -- :MasonToolsUpdate to install tools and check for updates.
  -- Default: true
  run_on_start = true,

  -- set a delay (in ms) before the installation starts. This is only
  -- effective if run_on_start is set to true.
  -- e.g.: 5000 = 5 second delay, 10000 = 10 second delay, etc...
  -- Default: 0
  start_delay = 3000, -- 3 second delay

}

-- On update run
-- :MasonToolsInstall
