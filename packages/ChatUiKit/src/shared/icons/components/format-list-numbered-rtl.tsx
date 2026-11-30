import Svg, { Path } from "react-native-svg";
import type { SvgProps } from "react-native-svg";
// ENG-41386: RTL drawing of format-list-numbered (design: numbers on the right). The digits move,
// they are not mirrored; the lines move to the left.
const SvgComponent = ({ height, width, color }: SvgProps) => (
  <Svg width={width} height={height} fill='none' viewBox='0 0 24 24'>
    <Path
      fill={color}
      transform='translate(17 0)'
      d='M2 17h2v.5H3v1h1v.5H2v1h3v-4H2zm1-9h1V4H2v1h1zm-1 3h1.8L2 13.1v.9h3v-1H3.2L5 10.9V10H2z'
    />
    <Path fill={color} d='M3 5v2h14V5zM3 19h14v-2H3zM3 13h14v-2H3z' />
  </Svg>
);
export default SvgComponent;
