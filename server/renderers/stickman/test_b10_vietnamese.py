import unittest
from PIL import Image
from b10_captions import draw_caption


class CaptionTest(unittest.TestCase):
    def test_accented_caption_at_peak_scale(self):
        for size in [(960, 540), (540, 960)]:
            for text in ['Nhớ điều cô ấy thích', 'Chiều thứ Bảy, 3 giờ nhé?']:
                with self.subTest(size=size, text=text):
                    image = Image.new('RGBA', size)
                    draw_caption(image, .096, 0, 1, [[(text, 'base')]])
                    left, top, right, bottom = image.getbbox()
                    self.assertGreater(min(left, top), 0)
                    self.assertLess(right, size[0])
                    self.assertLess(bottom, size[1])
