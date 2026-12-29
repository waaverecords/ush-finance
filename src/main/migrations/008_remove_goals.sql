-- Goals and the retirement plan were removed from the app.
DROP TABLE goals;
DELETE FROM settings WHERE key IN (
    'birth_year', 'retirement_age', 'retirement_income_yearly', 'pensions_yearly', 'retirement_monthly',
    'return_pct', 'volatility_pct', 'inflation_pct', 'withdrawal_pct');
