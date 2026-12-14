<?php

use Tests\TestCase;

/*
|--------------------------------------------------------------------------
| Test Case
|--------------------------------------------------------------------------
|
| The default test case provides a convenient way to interact with your
| application while testing.pest() helper allows you to configure the
| test case used for all tests, as well as other options.
|
*/

pest()->extend(TestCase::class);

/*
|--------------------------------------------------------------------------
| Browser Testing
|--------------------------------------------------------------------------
|
| Pest v4 includes first-class browser testing support via Playwright.
| Configure browser options here.
|
*/

pest()->browser()->headed(false);
