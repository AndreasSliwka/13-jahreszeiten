#!/bin/bash

# set -x

set_projection() {
	case "$1" in
		abends_hauptstr.jpeg)
			export PROJECTION="0,0 486,630 %w,0 910,727 0,%h 500,1046 %w,%h 936,1065"
			export ADJUSTEMENT="-modulate 50,100,100"
			;;

		nachmittag_klotzstr.jpeg)
			export PROJECTION="0,0 281,171 %w,0 815,87 %w,%h 838,532 0,%h 169,558"
			export ADJUSTEMENT="-modulate 90,100,100"
			;;

		nachmittags_hauptstr.jpeg)
			export PROJECTION="0,0 213,474 %w,0 465,527 0,%h 204,719 %w,%h 472,732 "
			export ADJUSTEMENT="-modulate 90,100,100"
			;;

		*)
		echo "no projection for $1"
		exit 1
	esac
}

PLACEHOLDER_DIR=`dirname $0`

export INPUT_PIC="$1"
export SMALL_PIC=`dirname "$INPUT_PIC"`/reduced.jpg
echo "creating $SMALL_PIC"
magick "$INPUT_PIC" -resize 1024x768 "$SMALL_PIC"
for BACKGROUND_PIC in abends_hauptstr.jpeg nachmittag_klotzstr.jpeg nachmittags_hauptstr.jpeg ; do 
	set_projection $BACKGROUND_PIC
	OUTPUT_PIC=`dirname '$INPUT_PIC'`/$BACKGROUND_PIC
	rm $OUTPUT_PIC
	echo "creating $OUTPUT_PIC"
        magick "$PLACEHOLDER_DIR/$BACKGROUND_PIC" \
		\( "$SMALL_PIC" -virtual-pixel transparent +distort perspective "$PROJECTION" $ADJUSTEMENT \) \
		-layers flatten $OUTPUT_PIC
$OUTPUT
done
