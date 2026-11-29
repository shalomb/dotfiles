local E = require("config.editorial")

describe("editorial mode", function()
  before_each(function()
    vim.cmd("enew!")
    vim.wo.number, vim.wo.relativenumber, vim.wo.wrap = true, true, false
    vim.wo.cursorline, vim.wo.signcolumn, vim.wo.colorcolumn = true, "yes", "80"
    vim.o.laststatus, vim.o.showmode, vim.o.ruler = 2, true, true
    vim.o.scrolloff = 3
    vim.diagnostic.enable(true)
    if E.active() then E.disable() end
  end)

  it("strips chrome and enables prose options when on", function()
    E.enable()
    assert.is_true(E.active())
    assert.is_false(vim.wo.number)
    assert.is_false(vim.wo.relativenumber)
    assert.is_false(vim.wo.cursorline)
    assert.are.equal("no", vim.wo.signcolumn)
    assert.are.equal("", vim.wo.colorcolumn)
    assert.is_true(vim.wo.wrap)
    assert.is_true(vim.wo.linebreak)
    assert.is_true(vim.wo.spell)
    assert.are.equal(0, vim.o.laststatus)
    assert.is_false(vim.o.showmode)
    assert.are.equal(999, vim.o.scrolloff)
    assert.is_false(vim.diagnostic.is_enabled())
  end)

  it("restores every option it touched when off", function()
    E.enable()
    E.disable()
    assert.is_false(E.active())
    assert.is_true(vim.wo.number)
    assert.is_true(vim.wo.relativenumber)
    assert.is_false(vim.wo.wrap)
    assert.are.equal("yes", vim.wo.signcolumn)
    assert.are.equal("80", vim.wo.colorcolumn)
    assert.are.equal(2, vim.o.laststatus)
    assert.is_true(vim.o.showmode)
    assert.are.equal(3, vim.o.scrolloff)
    assert.is_true(vim.diagnostic.is_enabled())
  end)

  it("toggle flips state and enable is idempotent", function()
    E.toggle()
    assert.is_true(E.active())
    E.enable() -- must not overwrite the saved snapshot
    E.toggle()
    assert.is_false(E.active())
    assert.is_true(vim.wo.number)
  end)
end)
