OpenStudio PAT
==============

Version 3.11.0
--------------
* Fixed discrete variable weights being dropped in algorithmic mode. In PAT 3.5.0 through 3.11.0-rc1 the Weight field showed a weight that was not a multiple of 0.1 (for example 0.85) but did not save it, and the analysis ran as if that weight had been left blank. Blank weights share what the saved weights leave over, so 0.85 / 0.15 ran as 0.5 / 0.5, and 0.85 / 0.10 / 0.05 ran as 0.45 / 0.10 / 0.45. PAT 3.4.0 and earlier were not affected.
  * To check an analysis run with an affected version, compare each `values_and_weights` list in the analysis JSON (`<analysis name>.json` in the project folder) with the weights that were intended.
* Opening a project now warns when a discrete variable value has no saved weight, and marks those values on the Analysis tab. Projects saved by an affected version look like this after a weight was dropped. Enter the weights again and save.
* A weight outside 0 to 1 is now marked on the Analysis tab and stops the OSA export and the run with a message. It was previously dropped without notice.
* Weights that add up to more than 1 now stop the OSA export and the run with a message. The analysis previously ran with the weights rescaled by the server.
* The Delta X field no longer drops values with more than two decimal places.
* Starting a run no longer deletes the results of the previous run when the OSA export stops with an error. The old results are now deleted only after the OSA has been exported.
